(function () {
  'use strict';

  var API_BASE = (function () {
    try {
      return localStorage.getItem('ds.chat.apiBase') || 'https://api.deepseek.com';
    } catch (err) {
      return 'https://api.deepseek.com';
    }
  })();
  var SETTINGS_KEY = 'ds.chat.settings.v1';
  var MESSAGES_KEY = 'ds.chat.messages.v1';
  var DEFAULT_SETTINGS = {
    apiKey: '',
    model: 'deepseek-flash',
    thinking: 'high',
    system: '',
    autoRead: false
  };
  var THINKING_LABELS = {
    disabled: '不思考',
    low: '思考：低',
    high: '思考：高',
    max: '思考：最高'
  };
  var FINISH_LABELS = {
    length: '达到长度上限',
    content_filter: '内容被过滤',
    insufficient_system_resource: '资源不足，回复中断',
    aborted: '已中断'
  };

  var els = {};
  var settings = loadSettings();
  var messages = loadMessages();
  var streaming = false;
  var abortController = null;
  var streamCtx = null;
  var streamRenderQueued = false;
  var recognition = null;
  var listening = false;
  var deferredInstall = null;
  var toastTimer = null;
  var stickToBottom = true;
  var pendingImage = null;

  /* ------------------------------------------------------------------ */
  /* storage                                                             */
  /* ------------------------------------------------------------------ */

  function loadSettings() {
    try {
      var raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return Object.assign({}, DEFAULT_SETTINGS);
      var parsed = JSON.parse(raw);
      return {
        apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
        model: parsed.model === 'deepseek-v4-pro' ? 'deepseek-v4-pro' : 'deepseek-flash',
        thinking: ['disabled', 'low', 'high', 'max'].indexOf(parsed.thinking) !== -1 ? parsed.thinking : 'high',
        system: typeof parsed.system === 'string' ? parsed.system : '',
        autoRead: !!parsed.autoRead
      };
    } catch (err) {
      return Object.assign({}, DEFAULT_SETTINGS);
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (err) {
      /* storage may be unavailable (private mode); keep in-memory settings */
    }
  }

  function loadMessages() {
    try {
      var raw = localStorage.getItem(MESSAGES_KEY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      var cleaned = [];
      for (var i = 0; i < arr.length; i++) {
        var m = arr[i];
        if (!m || (m.role !== 'user' && m.role !== 'assistant')) continue;
        var content = typeof m.content === 'string' ? m.content : '';
        var error = typeof m.error === 'string' ? m.error : '';
        var reasoning = typeof m.reasoning === 'string' ? m.reasoning : '';
        var images = [];
        if (m.role === 'user' && Array.isArray(m.images)) {
          for (var j = 0; j < m.images.length && j < 4; j++) {
            var img = m.images[j];
            if (img && typeof img.dataUrl === 'string' && img.dataUrl.indexOf('data:image/') === 0) {
              images.push({ dataUrl: img.dataUrl, name: typeof img.name === 'string' ? img.name : '' });
            }
          }
        }
        if (!content && !error && !reasoning && !images.length) continue;
        cleaned.push({
          role: m.role,
          content: content,
          reasoning: reasoning,
          images: images,
          usage: m.usage && typeof m.usage === 'object' ? m.usage : null,
          error: error,
          finishReason: typeof m.finishReason === 'string' ? m.finishReason : '',
          ts: typeof m.ts === 'number' ? m.ts : Date.now()
        });
      }
      return cleaned;
    } catch (err) {
      return [];
    }
  }

  function saveMessages() {
    var payload = messages.map(function (m) {
      var images = [];
      if (m.role === 'user' && Array.isArray(m.images)) {
        for (var j = 0; j < m.images.length; j++) {
          if (m.images[j] && m.images[j].dataUrl) {
            images.push({ dataUrl: m.images[j].dataUrl, name: m.images[j].name || '' });
          }
        }
      }
      return {
        role: m.role,
        content: m.content || '',
        reasoning: m.reasoning || '',
        images: images,
        usage: m.usage || null,
        error: m.error || '',
        finishReason: m.finishReason || '',
        ts: m.ts || Date.now()
      };
    });
    try {
      localStorage.setItem(MESSAGES_KEY, JSON.stringify(payload));
      return;
    } catch (err) {
      /* localStorage is full: drop the oldest pictures first, keep the text */
    }
    for (var i = 0; i < payload.length; i++) {
      if (!payload[i].images.length) continue;
      payload[i] = Object.assign({}, payload[i], { images: [] });
      try {
        localStorage.setItem(MESSAGES_KEY, JSON.stringify(payload));
        return;
      } catch (err2) {
        /* still too big */
      }
    }
    try {
      localStorage.setItem(MESSAGES_KEY, JSON.stringify(payload.slice(-40)));
    } catch (err3) {
      /* give up on persistence, chat still works in memory */
    }
  }

  /* ------------------------------------------------------------------ */
  /* small helpers                                                       */
  /* ------------------------------------------------------------------ */

  function fmtNumber(n) {
    try {
      return Number(n).toLocaleString('zh-CN');
    } catch (err) {
      return String(n);
    }
  }

  function toast(message) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      els.toast.classList.remove('show');
    }, 2400);
  }

  function copyText(text) {
    if (!text) return;
    var fallback = function () {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        toast('已复制');
      } catch (err) {
        toast('复制失败，请手动选择文本');
      }
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () {
        toast('已复制');
      }, fallback);
    } else {
      fallback();
    }
  }

  function updateModelBadge() {
    if (!els.modelBadge) return;
    els.modelBadge.textContent = settings.model + ' · ' + (THINKING_LABELS[settings.thinking] || THINKING_LABELS.high);
  }

  /* ------------------------------------------------------------------ */
  /* rendering                                                           */
  /* ------------------------------------------------------------------ */

  function updateMeta(el, msg) {
    if (!el) return;
    var parts = [];
    if (msg.usage) {
      var u = msg.usage;
      if (typeof u.prompt_tokens === 'number' && typeof u.completion_tokens === 'number') {
        var text = '输入 ' + fmtNumber(u.prompt_tokens) + ' · 输出 ' + fmtNumber(u.completion_tokens) + ' tokens';
        if (typeof u.prompt_cache_hit_tokens === 'number' && u.prompt_cache_hit_tokens > 0) {
          text += '（缓存命中 ' + fmtNumber(u.prompt_cache_hit_tokens) + '）';
        }
        parts.push(text);
      }
    }
    if (msg.finishReason && msg.finishReason !== 'stop' && FINISH_LABELS[msg.finishReason]) {
      parts.push(FINISH_LABELS[msg.finishReason]);
    }
    el.textContent = parts.join(' · ');
  }

  function buildMessageEl(msg, index) {
    var article = document.createElement('article');
    article.className = 'msg ' + msg.role + (msg.error ? ' is-error' : '');
    article.dataset.index = String(index);

    if (msg.role === 'assistant') {
      var avatar = document.createElement('div');
      avatar.className = 'avatar';
      avatar.innerHTML = '<img src="icons/icon-192.png" alt="">';
      article.appendChild(avatar);
    }

    var body = document.createElement('div');
    body.className = 'msg-body';

    if (msg.role === 'assistant') {
      var thinkingWrap = document.createElement('div');
      thinkingWrap.className = 'thinking-wrap';
      thinkingWrap.hidden = !msg.reasoning;
      thinkingWrap.innerHTML =
        '<details class="thinking"><summary><span>思考过程</span></summary>' +
        '<div class="thinking-text"></div></details>';
      var thinkingText = thinkingWrap.querySelector('.thinking-text');
      thinkingText.textContent = msg.reasoning || '';
      body.appendChild(thinkingWrap);
    }

    if (msg.images && msg.images.length) {
      var imagesWrap = document.createElement('div');
      imagesWrap.className = 'msg-images';
      for (var imgIndex = 0; imgIndex < msg.images.length; imgIndex++) {
        var imgEl = document.createElement('img');
        imgEl.className = 'msg-image';
        imgEl.src = msg.images[imgIndex].dataUrl;
        imgEl.alt = '发送的图片';
        imgEl.title = '点击查看大图';
        imagesWrap.appendChild(imgEl);
      }
      body.appendChild(imagesWrap);
    }

    var content = document.createElement('div');
    content.className = 'content markdown';
    content.innerHTML = msg.content ? window.renderMarkdown(msg.content) : '';
    body.appendChild(content);

    if (msg.error) {
      var errorBox = document.createElement('div');
      errorBox.className = 'error-box';
      errorBox.textContent = msg.error;
      body.appendChild(errorBox);
    }

    var meta = document.createElement('div');
    meta.className = 'meta';
    updateMeta(meta, msg);
    body.appendChild(meta);

    var actions = document.createElement('div');
    actions.className = 'msg-actions';
    var canSpeak = typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined';
    var hasContent = !!msg.content;
    actions.innerHTML =
      (hasContent ? '<button type="button" class="act" data-act="copy">复制</button>' : '') +
      (msg.role === 'assistant' && canSpeak && hasContent ? '<button type="button" class="act" data-act="speak">朗读</button>' : '') +
      (msg.error ? '<button type="button" class="act" data-act="retry">重试</button>' : '');
    if (actions.innerHTML) body.appendChild(actions);

    article.appendChild(body);
    return article;
  }

  function renderAll(forceScroll) {
    els.messageList.innerHTML = '';
    els.emptyState.hidden = messages.length > 0;
    for (var i = 0; i < messages.length; i++) {
      els.messageList.appendChild(buildMessageEl(messages[i], i));
    }
    if (forceScroll !== false) scrollToBottom(true);
  }

  function scrollToBottom(force) {
    if (!els.messages) return;
    if (force || stickToBottom) {
      els.messages.scrollTop = els.messages.scrollHeight;
      stickToBottom = true;
    }
  }

  function renderStreamingMessage() {
    if (!streamCtx) return;
    var ctx = streamCtx;
    var msg = ctx.msg;

    if (ctx.thinkingWrap) {
      ctx.thinkingWrap.hidden = !msg.reasoning;
      if (ctx.thinkingEl) ctx.thinkingEl.textContent = msg.reasoning || '';
    }
    if (msg.content) {
      ctx.contentEl.innerHTML = window.renderMarkdown(msg.content);
    } else {
      ctx.contentEl.innerHTML = '<span class="typing-dots" aria-label="正在输入"><i></i><i></i><i></i></span>';
    }
    updateMeta(ctx.metaEl, msg);
    if (stickToBottom) scrollToBottom(true);
  }

  function scheduleStreamRender(immediate) {
    if (!streamCtx) return;
    if (immediate) {
      renderStreamingMessage();
      return;
    }
    if (streamRenderQueued) return;
    streamRenderQueued = true;
    window.requestAnimationFrame(function () {
      streamRenderQueued = false;
      renderStreamingMessage();
    });
  }

  /* ------------------------------------------------------------------ */
  /* API                                                                 */
  /* ------------------------------------------------------------------ */

  function buildApiMessages() {
    var out = [];
    var system = (settings.system || '').trim();
    if (system) out.push({ role: 'system', content: system });
    for (var i = 0; i < messages.length; i++) {
      var m = messages[i];
      var hasImages = m.role === 'user' && Array.isArray(m.images) && m.images.length > 0;
      if (!m.content && !hasImages) continue;
      if (m.role === 'user' && hasImages) {
        var parts = [];
        for (var j = 0; j < m.images.length; j++) {
          parts.push({ type: 'image_url', image_url: { url: m.images[j].dataUrl } });
        }
        if (m.content) parts.push({ type: 'text', text: m.content });
        out.push({ role: 'user', content: parts });
      } else if (m.content && (m.role === 'user' || m.role === 'assistant')) {
        out.push({ role: m.role, content: m.content });
      }
    }
    return out;
  }

  function buildRequestBody(apiMessages) {
    var body = {
      model: settings.model,
      messages: apiMessages,
      stream: true,
      stream_options: { include_usage: true }
    };
    if (settings.thinking === 'disabled') {
      body.thinking = { type: 'disabled' };
    } else {
      body.thinking = { type: 'enabled' };
      body.reasoning_effort = settings.thinking;
    }
    return body;
  }

  function friendlyHttpError(status, detail) {
    var serverMessage = '';
    try {
      var parsed = JSON.parse(detail);
      if (parsed && parsed.error && parsed.error.message) serverMessage = parsed.error.message;
    } catch (err) {
      /* not JSON */
    }
    var base;
    if (status === 401) base = 'API Key 无效或已过期，请到「设置」里检查。';
    else if (status === 402) base = '账户余额不足，请到 DeepSeek 开放平台充值。';
    else if (status === 429) base = '请求太频繁或额度受限，请稍后再试。';
    else if (status >= 500) base = 'DeepSeek 服务暂时不可用，请稍后重试。';
    else if (status === 400) base = '请求参数有问题：' + (serverMessage || 'HTTP 400');
    else base = '请求失败（HTTP ' + status + '）。';
    return serverMessage && status !== 400 ? base + ' 服务端信息：' + serverMessage : base;
  }

  function processSSEEvent(raw, msg) {
    var lines = raw.split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var trimmed = lines[i].trim();
      if (trimmed.indexOf('data:') !== 0) continue;
      var data = trimmed.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      var obj;
      try {
        obj = JSON.parse(data);
      } catch (err) {
        continue;
      }
      if (obj.error) {
        throw new Error(obj.error.message || '服务端返回错误');
      }
      var choice = obj.choices && obj.choices[0];
      if (choice) {
        var delta = choice.delta || {};
        if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
          msg.reasoning += delta.reasoning_content;
        }
        if (typeof delta.content === 'string' && delta.content) {
          msg.content += delta.content;
        }
        if (choice.finish_reason) msg.finishReason = choice.finish_reason;
      }
      if (obj.usage) msg.usage = obj.usage;
      scheduleStreamRender();
    }
  }

  function processSSEBuffer(buffer, msg) {
    while (true) {
      var match = /\r?\n\r?\n/.exec(buffer);
      if (!match) break;
      var raw = buffer.slice(0, match.index);
      buffer = buffer.slice(match.index + match[0].length);
      processSSEEvent(raw, msg);
    }
    return buffer;
  }

  async function consumeStream(body, msg) {
    var reader = body.getReader();
    var decoder = new TextDecoder('utf-8');
    var buffer = '';
    while (true) {
      var step = await reader.read();
      if (step.done) break;
      buffer += decoder.decode(step.value, { stream: true });
      buffer = processSSEBuffer(buffer, msg);
    }
    buffer += decoder.decode();
    if (buffer.trim()) processSSEBuffer(buffer + '\n\n', msg);
    scheduleStreamRender(true);
  }

  function stopGeneration() {
    if (abortController) abortController.abort();
  }

  function setBusyUI(busy) {
    streaming = busy;
    els.sendBtn.hidden = busy;
    els.stopBtn.hidden = !busy;
  }

  async function requestReply() {
    if (streaming) return;
    if (!ensureKey()) return;
    if (settings.model === 'deepseek-v4-pro' && conversationHasImages()) ensureVisionModel();
    var apiMessages = buildApiMessages();
    if (!apiMessages.length) return;

    var assistant = {
      role: 'assistant',
      content: '',
      reasoning: '',
      usage: null,
      error: '',
      finishReason: '',
      ts: Date.now()
    };
    messages.push(assistant);
    renderAll(true);

    var el = els.messageList.lastElementChild;
    if (!el) return;
    el.classList.add('streaming');
    var details = el.querySelector('details');
    if (details) details.open = true;
    streamCtx = {
      el: el,
      msg: assistant,
      contentEl: el.querySelector('.content'),
      thinkingWrap: el.querySelector('.thinking-wrap'),
      thinkingEl: el.querySelector('.thinking-text'),
      metaEl: el.querySelector('.meta')
    };

    var controller = new AbortController();
    abortController = controller;
    setBusyUI(true);

    var failure = '';
    try {
      var response = await fetch(API_BASE + '/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + settings.apiKey,
          'Accept': 'text/event-stream'
        },
        body: JSON.stringify(buildRequestBody(apiMessages)),
        signal: controller.signal
      });
      if (!response.ok) {
        var detail = '';
        try {
          detail = await response.text();
        } catch (err) {
          detail = '';
        }
        throw new Error(friendlyHttpError(response.status, detail));
      }
      if (!response.body) throw new Error('当前浏览器不支持流式读取响应。');
      await consumeStream(response.body, assistant);
    } catch (err) {
      if (err && err.name === 'AbortError') {
        if (!assistant.content && !assistant.reasoning) {
          failure = '已停止生成';
        } else {
          assistant.finishReason = assistant.finishReason || 'aborted';
        }
      } else {
        failure = (err && err.message) ? err.message : '请求失败，请检查网络后重试。';
      }
    } finally {
      if (failure) assistant.error = failure;
      assistant.ts = Date.now();
      streaming = false;
      abortController = null;
      streamCtx = null;
      streamRenderQueued = false;
      setBusyUI(false);
      renderAll(stickToBottom);
      saveMessages();
      maybeAutoRead(assistant);
    }
  }

  function ensureKey() {
    if (settings.apiKey) return true;
    toast('请先填写 API Key');
    openSettings(true);
    return false;
  }

  function conversationHasImages() {
    for (var i = 0; i < messages.length; i++) {
      if (messages[i].role === 'user' && Array.isArray(messages[i].images) && messages[i].images.length) return true;
    }
    return false;
  }

  function ensureVisionModel() {
    if (settings.model !== 'deepseek-v4-pro') return;
    settings.model = 'deepseek-flash';
    saveSettings();
    updateModelBadge();
    if (els.modelSelect) els.modelSelect.value = 'deepseek-flash';
    toast('图片识别需要 deepseek-flash，已自动切换模型');
  }

  /* ------------------------------------------------------------------ */
  /* actions                                                             */
  /* ------------------------------------------------------------------ */

  async function handleSend() {
    if (streaming) return;
    var text = els.input.value.trim();
    var image = pendingImage;
    if (!text && !image) return;
    if (!ensureKey()) return;
    if (image) ensureVisionModel();
    if (listening && recognition) {
      try { recognition.stop(); } catch (err) { /* ignore */ }
    }
    stopSpeaking();

    messages.push({
      role: 'user',
      content: text,
      reasoning: '',
      images: image ? [{ dataUrl: image.dataUrl, name: image.name || '' }] : [],
      usage: null,
      error: '',
      finishReason: '',
      ts: Date.now()
    });
    els.input.value = '';
    pendingImage = null;
    renderPendingImage();
    autoGrowInput();
    stickToBottom = true;
    renderAll(true);
    saveMessages();
    await requestReply();
  }

  function retryMessage(index) {
    if (streaming) return;
    if (index !== messages.length - 1) return;
    stopSpeaking();
    messages.pop();
    renderAll(false);
    saveMessages();
    if (messages.length && messages[messages.length - 1].role === 'user') requestReply();
  }

  function newChat() {
    if (streaming) {
      toast('请先停止当前回复');
      return;
    }
    if (messages.length && !window.confirm('清空当前对话并开始新对话？')) return;
    stopSpeaking();
    messages = [];
    clearPendingImage();
    saveMessages();
    renderAll(true);
    if (els.input) els.input.focus();
  }

  function clearChat() {
    if (streaming) {
      toast('请先停止当前回复');
      return;
    }
    if (!messages.length) {
      toast('当前没有对话');
      return;
    }
    if (!window.confirm('确定清空当前对话？此操作无法撤销。')) return;
    stopSpeaking();
    messages = [];
    clearPendingImage();
    saveMessages();
    renderAll(true);
    toast('对话已清空');
  }

  function autoGrowInput() {
    if (!els.input) return;
    var max = 160;
    els.input.style.height = 'auto';
    els.input.style.height = Math.min(els.input.scrollHeight, max) + 'px';
    els.input.style.overflowY = els.input.scrollHeight > max ? 'auto' : 'hidden';
  }

  /* ------------------------------------------------------------------ */
  /* images                                                              */
  /* ------------------------------------------------------------------ */

  function renderPendingImage() {
    if (!els.pendingImage) return;
    if (pendingImage && pendingImage.dataUrl) {
      els.pendingImagePreview.src = pendingImage.dataUrl;
      els.pendingImage.hidden = false;
    } else {
      els.pendingImage.hidden = true;
      els.pendingImagePreview.removeAttribute('src');
    }
  }

  function clearPendingImage() {
    pendingImage = null;
    renderPendingImage();
  }

  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      var objectUrl = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var maxSide = 1600;
          var width = img.naturalWidth || img.width;
          var height = img.naturalHeight || img.height;
          if (!width || !height) throw new Error('无法读取图片尺寸');
          var scale = Math.min(1, maxSide / Math.max(width, height));
          var targetW = Math.max(1, Math.round(width * scale));
          var targetH = Math.max(1, Math.round(height * scale));
          var canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          var dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          URL.revokeObjectURL(objectUrl);
          if (!dataUrl || dataUrl.length < 22) {
            reject(new Error('图片转换失败'));
            return;
          }
          resolve({ dataUrl: dataUrl, name: file.name || 'photo.jpg', width: targetW, height: targetH });
        } catch (err) {
          URL.revokeObjectURL(objectUrl);
          reject(err);
        }
      };
      img.onerror = function () {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('这张图片的格式浏览器读不了'));
      };
      img.src = objectUrl;
    });
  }

  function setupImageInput() {
    if (!els.attachBtn || !els.imageInput) return;
    els.attachBtn.addEventListener('click', function () {
      els.imageInput.click();
    });
    els.imageInput.addEventListener('change', function () {
      var file = els.imageInput.files && els.imageInput.files[0];
      els.imageInput.value = '';
      if (!file) return;
      if (!file.type || file.type.indexOf('image/') !== 0) {
        toast('请选择图片文件');
        return;
      }
      if (file.size > 30 * 1024 * 1024) {
        toast('图片太大了，请选 30MB 以内的');
        return;
      }
      toast('正在处理图片…');
      compressImage(file).then(function (result) {
        pendingImage = result;
        renderPendingImage();
        if (settings.model === 'deepseek-v4-pro') {
          ensureVisionModel();
        } else {
          toast('图片已就绪，输入问题后点发送');
        }
      }).catch(function (err) {
        toast('图片读取失败：' + (err && err.message ? err.message : '请换一张试试'));
      });
    });
    els.removeImageBtn.addEventListener('click', clearPendingImage);
  }

  function openImageViewer(src) {
    if (!els.imageViewer) return;
    els.imageViewerImg.src = src;
    els.imageViewer.hidden = false;
  }

  function closeImageViewer() {
    if (!els.imageViewer) return;
    els.imageViewer.hidden = true;
    els.imageViewerImg.removeAttribute('src');
  }

  /* ------------------------------------------------------------------ */
  /* speech                                                              */
  /* ------------------------------------------------------------------ */

  function setupSpeech() {
    if (!els.micBtn) return;
    var SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition || !window.isSecureContext) return;
    els.micBtn.hidden = false;

    els.micBtn.addEventListener('click', function () {
      if (listening && recognition) {
        try { recognition.stop(); } catch (err) { /* ignore */ }
        return;
      }
      try {
        recognition = new SpeechRecognition();
        recognition.lang = 'zh-CN';
        recognition.interimResults = true;
        recognition.continuous = false;
        recognition.maxAlternatives = 1;

        var baseText = els.input.value;
        var committed = '';
        recognition.onstart = function () {
          listening = true;
          els.micBtn.classList.add('recording');
          els.input.placeholder = '正在听…';
        };
        recognition.onresult = function (event) {
          var interim = '';
          for (var i = event.resultIndex; i < event.results.length; i++) {
            var result = event.results[i];
            if (result.isFinal) committed += result[0].transcript;
            else interim += result[0].transcript;
          }
          var spoken = (committed + interim).trim();
          els.input.value = (baseText ? baseText.replace(/\s+$/, '') + ' ' : '') + spoken;
          autoGrowInput();
        };
        recognition.onerror = function (event) {
          if (event.error === 'aborted' || event.error === 'no-speech') return;
          toast('语音识别失败：' + (event.error || '未知错误'));
        };
        recognition.onend = function () {
          listening = false;
          els.micBtn.classList.remove('recording');
          els.input.placeholder = '发消息…';
        };
        recognition.start();
      } catch (err) {
        listening = false;
        els.micBtn.classList.remove('recording');
        toast('无法启动语音输入');
      }
    });
  }

  function speak(text) {
    if (!('speechSynthesis' in window) || typeof window.SpeechSynthesisUtterance === 'undefined') {
      toast('当前浏览器不支持朗读');
      return;
    }
    try {
      window.speechSynthesis.cancel();
      var utterance = new window.SpeechSynthesisUtterance(window.markdownToPlain(text));
      utterance.lang = 'zh-CN';
      utterance.rate = 1.05;
      window.speechSynthesis.speak(utterance);
    } catch (err) {
      toast('朗读失败');
    }
  }

  function stopSpeaking() {
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (err) { /* ignore */ }
    }
  }

  function maybeAutoRead(msg) {
    if (!settings.autoRead || msg.error) return;
    if (!msg.content) return;
    speak(msg.content);
  }

  /* ------------------------------------------------------------------ */
  /* settings dialog                                                     */
  /* ------------------------------------------------------------------ */

  function openSettings(focusKey) {
    if (!els.settingsDialog) return;
    els.apiKeyInput.value = settings.apiKey;
    els.modelSelect.value = settings.model;
    els.thinkingSelect.value = settings.thinking;
    els.systemInput.value = settings.system;
    els.autoReadToggle.checked = settings.autoRead;
    els.testResult.textContent = '';
    els.testResult.className = 'test-result';
    if (!els.settingsDialog.open) els.settingsDialog.showModal();
    if (focusKey) window.setTimeout(function () { els.apiKeyInput.focus(); }, 60);
  }

  function saveSettingsFromForm() {
    settings = {
      apiKey: els.apiKeyInput.value.trim(),
      model: els.modelSelect.value === 'deepseek-v4-pro' ? 'deepseek-v4-pro' : 'deepseek-flash',
      thinking: ['disabled', 'low', 'high', 'max'].indexOf(els.thinkingSelect.value) !== -1 ? els.thinkingSelect.value : 'high',
      system: els.systemInput.value,
      autoRead: !!els.autoReadToggle.checked
    };
    saveSettings();
    updateModelBadge();
  }

  async function testKey() {
    var key = els.apiKeyInput.value.trim();
    els.testResult.className = 'test-result';
    if (!key) {
      els.testResult.textContent = '请先填写 API Key';
      els.testResult.classList.add('bad');
      return;
    }
    els.testResult.textContent = '测试中…';
    els.testKeyBtn.disabled = true;
    var controller = new AbortController();
    var timer = window.setTimeout(function () { controller.abort(); }, 15000);
    try {
      var response = await fetch(API_BASE + '/models', {
        headers: { 'Authorization': 'Bearer ' + key },
        signal: controller.signal
      });
      if (response.ok) {
        els.testResult.textContent = '连接成功 ✓';
        els.testResult.classList.add('good');
      } else if (response.status === 401) {
        els.testResult.textContent = '连接失败：API Key 无效';
        els.testResult.classList.add('bad');
      } else if (response.status === 402) {
        els.testResult.textContent = '连接失败：账户余额不足';
        els.testResult.classList.add('bad');
      } else {
        els.testResult.textContent = '连接失败：HTTP ' + response.status;
        els.testResult.classList.add('bad');
      }
    } catch (err) {
      els.testResult.textContent = err && err.name === 'AbortError' ? '连接超时，请检查网络' : '连接失败：' + (err && err.message ? err.message : '网络错误');
      els.testResult.classList.add('bad');
    } finally {
      window.clearTimeout(timer);
      els.testKeyBtn.disabled = false;
    }
  }

  /* ------------------------------------------------------------------ */
  /* boot                                                                */
  /* ------------------------------------------------------------------ */

  function cacheEls() {
    els.messages = document.getElementById('messages');
    els.messageList = document.getElementById('messageList');
    els.emptyState = document.getElementById('emptyState');
    els.input = document.getElementById('input');
    els.chatForm = document.getElementById('chatForm');
    els.sendBtn = document.getElementById('sendBtn');
    els.stopBtn = document.getElementById('stopBtn');
    els.micBtn = document.getElementById('micBtn');
    els.attachBtn = document.getElementById('attachBtn');
    els.imageInput = document.getElementById('imageInput');
    els.pendingImage = document.getElementById('pendingImage');
    els.pendingImagePreview = document.getElementById('pendingImagePreview');
    els.removeImageBtn = document.getElementById('removeImageBtn');
    els.imageViewer = document.getElementById('imageViewer');
    els.imageViewerImg = document.getElementById('imageViewerImg');
    els.closeImageViewer = document.getElementById('closeImageViewer');
    els.newChatBtn = document.getElementById('newChatBtn');
    els.settingsBtn = document.getElementById('settingsBtn');
    els.modelBadge = document.getElementById('modelBadge');
    els.settingsDialog = document.getElementById('settingsDialog');
    els.settingsForm = document.getElementById('settingsForm');
    els.apiKeyInput = document.getElementById('apiKeyInput');
    els.toggleKeyBtn = document.getElementById('toggleKeyBtn');
    els.testKeyBtn = document.getElementById('testKeyBtn');
    els.testResult = document.getElementById('testResult');
    els.modelSelect = document.getElementById('modelSelect');
    els.thinkingSelect = document.getElementById('thinkingSelect');
    els.systemInput = document.getElementById('systemInput');
    els.autoReadToggle = document.getElementById('autoReadToggle');
    els.clearChatBtn = document.getElementById('clearChatBtn');
    els.installBtn = document.getElementById('installBtn');
    els.closeSettingsBtn = document.getElementById('closeSettingsBtn');
    els.cancelSettingsBtn = document.getElementById('cancelSettingsBtn');
    els.toast = document.getElementById('toast');
  }

  function bindEvents() {
    els.chatForm.addEventListener('submit', function (event) {
      event.preventDefault();
      handleSend();
    });
    els.input.addEventListener('input', autoGrowInput);
    els.input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault();
        handleSend();
      }
    });
    els.stopBtn.addEventListener('click', stopGeneration);
    els.newChatBtn.addEventListener('click', newChat);
    els.settingsBtn.addEventListener('click', openSettings);

    els.messages.addEventListener('scroll', function () {
      stickToBottom = els.messages.scrollHeight - els.messages.scrollTop - els.messages.clientHeight < 90;
    });

    els.messageList.addEventListener('click', function (event) {
      var target = event.target;
      if (target && target.classList && target.classList.contains('msg-image')) {
        openImageViewer(target.src);
        return;
      }
      var btn = target.closest('button');
      if (!btn) return;
      if (btn.classList.contains('code-copy')) {
        var block = btn.closest('.code-block');
        var code = block ? block.querySelector('code') : null;
        copyText(code ? code.textContent : '');
        return;
      }
      var act = btn.dataset.act;
      if (!act) return;
      var article = btn.closest('.msg');
      var index = article ? Number(article.dataset.index) : -1;
      var msg = messages[index];
      if (!msg) return;
      if (act === 'copy') copyText(msg.content || '');
      else if (act === 'speak') speak(msg.content || '');
      else if (act === 'retry') retryMessage(index);
    });

    if (els.imageViewer) {
      els.imageViewer.addEventListener('click', function (event) {
        if (event.target === els.imageViewer) closeImageViewer();
      });
      els.closeImageViewer.addEventListener('click', closeImageViewer);
      document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && !els.imageViewer.hidden) closeImageViewer();
      });
    }

    els.emptyState.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-prompt]');
      if (!btn) return;
      els.input.value = btn.dataset.prompt || '';
      autoGrowInput();
      els.input.focus();
    });

    els.settingsForm.addEventListener('submit', function (event) {
      event.preventDefault();
      saveSettingsFromForm();
      els.settingsDialog.close();
      toast('设置已保存');
    });
    els.closeSettingsBtn.addEventListener('click', function () { els.settingsDialog.close(); });
    if (els.cancelSettingsBtn) {
      els.cancelSettingsBtn.addEventListener('click', function () { els.settingsDialog.close(); });
    }
    els.toggleKeyBtn.addEventListener('click', function () {
      var isPassword = els.apiKeyInput.type === 'password';
      els.apiKeyInput.type = isPassword ? 'text' : 'password';
      els.toggleKeyBtn.textContent = isPassword ? '隐藏' : '显示';
    });
    els.testKeyBtn.addEventListener('click', testKey);
    els.clearChatBtn.addEventListener('click', clearChat);
    if (els.installBtn) {
      els.installBtn.addEventListener('click', async function () {
        if (!deferredInstall) return;
        try {
          deferredInstall.prompt();
          await deferredInstall.userChoice;
        } catch (err) {
          /* ignore */
        }
        deferredInstall = null;
        els.installBtn.hidden = true;
      });
    }
  }

  function setupInstallPrompt() {
    window.addEventListener('beforeinstallprompt', function (event) {
      event.preventDefault();
      deferredInstall = event;
      if (els.installBtn) els.installBtn.hidden = false;
    });
    window.addEventListener('appinstalled', function () {
      deferredInstall = null;
      if (els.installBtn) els.installBtn.hidden = true;
    });
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
    var register = function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* offline shell unavailable */ });
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }

  function init() {
    cacheEls();
    bindEvents();
    setupImageInput();
    setupSpeech();
    setupInstallPrompt();
    updateModelBadge();
    renderAll(true);
    autoGrowInput();
    registerServiceWorker();

    if (!settings.apiKey) {
      window.setTimeout(function () {
        if (!els.settingsDialog.open) openSettings(true);
      }, 450);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
