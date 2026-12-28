/* Minimal, safe markdown renderer for the DeepSeek mobile chat.
 * All input is HTML-escaped first; only a fixed set of tags is emitted. */
(function (global) {
  'use strict';

  var HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return HTML_ESCAPES[ch];
    });
  }

  var NUL = '\u0000';

  function codeBlockHtml(code, info) {
    var lang = String(info || '').trim().split(/\s+/)[0].replace(/[^A-Za-z0-9_+#.-]/g, '');
    var safeCode = escapeHtml(String(code).replace(/\n$/, ''));
    return '<div class="code-block">' +
      '<div class="code-head"><span class="code-lang">' + escapeHtml(lang || 'code') + '</span>' +
      '<button type="button" class="code-copy">复制</button></div>' +
      '<pre><code' + (lang ? ' class="language-' + escapeHtml(lang) + '"' : '') + '>' + safeCode + '</code></pre>' +
      '</div>';
  }

  function renderInline(escaped) {
    var codes = [];
    var links = [];
    var text = escaped;

    text = text.replace(/`([^`\n]+)`/g, function (match, code) {
      codes.push(code);
      return NUL + 'I' + (codes.length - 1) + NUL;
    });

    text = text.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, function (match, label, url) {
      links.push('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + label + '</a>');
      return NUL + 'L' + (links.length - 1) + NUL;
    });

    text = text.replace(/(^|[\s(])(https?:\/\/[^\s<\u0000\u3000-\u303F\uFF01-\uFF60\uFFE0-\uFFEF]+)/g, function (match, lead, rawUrl) {
      var url = rawUrl;
      var trail = '';
      var tailMatch = url.match(/[.,;:!?)\]}'"]+$/);
      if (tailMatch) {
        trail = tailMatch[0];
        url = url.slice(0, -trail.length);
      }
      if (!url) return match;
      links.push('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + '</a>');
      return lead + NUL + 'L' + (links.length - 1) + NUL + trail;
    });

    text = text
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
      .replace(/(^|[^*])\*([^\s*][^*\n]*?)\*(?!\*)/g, '$1<em>$2</em>');

    text = text.replace(/\u0000I(\d+)\u0000/g, function (match, idx) {
      return '<code>' + codes[+idx] + '</code>';
    });
    text = text.replace(/\u0000L(\d+)\u0000/g, function (match, idx) {
      return links[+idx];
    });
    return text;
  }

  function renderMarkdown(source) {
    var text = String(source == null ? '' : source).replace(/\r\n?/g, '\n');
    var blocks = [];

    text = text.replace(/```([^\n`]*)\n?([\s\S]*?)```/g, function (match, info, code) {
      blocks.push(codeBlockHtml(code, info));
      return '\n' + NUL + 'B' + (blocks.length - 1) + NUL + '\n';
    });

    var unclosed = text.indexOf('```');
    if (unclosed !== -1) {
      var before = text.slice(0, unclosed);
      var rest = text.slice(unclosed + 3);
      var newline = rest.indexOf('\n');
      var info = '';
      var code = rest;
      if (newline !== -1) {
        info = rest.slice(0, newline);
        code = rest.slice(newline + 1);
      }
      blocks.push(codeBlockHtml(code, info));
      text = before + '\n' + NUL + 'B' + (blocks.length - 1) + NUL + '\n';
    }

    text = renderInline(escapeHtml(text));

    var lines = text.split('\n');
    var out = [];
    var paragraph = [];

    function flushParagraph() {
      if (paragraph.length) {
        out.push('<p>' + paragraph.join('<br>') + '</p>');
        paragraph = [];
      }
    }

    var blockLine = /^\u0000B(\d+)\u0000$/;
    var headingLine = /^(#{1,6})\s+(.*)$/;
    var ulLine = /^\s*[-*+]\s+(.*)$/;
    var olLine = /^\s*(\d+)[.)]\s+(.*)$/;
    var quoteLine = /^&gt;\s?(.*)$/;

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var blockMatch = line.match(blockLine);
      if (blockMatch) {
        flushParagraph();
        out.push(blocks[+blockMatch[1]]);
        continue;
      }
      if (!line.trim()) {
        flushParagraph();
        continue;
      }
      var headingMatch = line.match(headingLine);
      if (headingMatch) {
        flushParagraph();
        var level = Math.min(headingMatch[1].length, 4);
        out.push('<h' + level + '>' + headingMatch[2] + '</h' + level + '>');
        continue;
      }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
        flushParagraph();
        out.push('<hr>');
        continue;
      }
      if (quoteLine.test(line)) {
        flushParagraph();
        var quoted = [];
        var j = i;
        while (j < lines.length) {
          var quotedMatch = lines[j].match(quoteLine);
          if (!quotedMatch) break;
          quoted.push(quotedMatch[1]);
          j++;
        }
        out.push('<blockquote>' + quoted.join('<br>') + '</blockquote>');
        i = j - 1;
        continue;
      }
      if (ulLine.test(line) || olLine.test(line)) {
        flushParagraph();
        var ordered = !ulLine.test(line);
        var itemRe = ordered ? olLine : ulLine;
        var items = [];
        var k = i;
        while (k < lines.length) {
          var itemMatch = lines[k].match(itemRe);
          if (!itemMatch) break;
          items.push(itemMatch[ordered ? 2 : 1]);
          k++;
        }
        out.push(ordered
          ? '<ol>' + items.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ol>'
          : '<ul>' + items.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul>');
        i = k - 1;
        continue;
      }
      paragraph.push(line);
    }
    flushParagraph();
    return out.join('');
  }

  function markdownToPlain(source) {
    return String(source == null ? '' : source)
      .replace(/```[\s\S]*?```/g, ' 代码块 ')
      .replace(/`([^`]*)`/g, '$1')
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/[*_~>]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  global.renderMarkdown = renderMarkdown;
  global.markdownToPlain = markdownToPlain;
  global.escapeHtml = escapeHtml;
})(typeof window !== 'undefined' ? window : globalThis);
