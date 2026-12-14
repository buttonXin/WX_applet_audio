// 全屏文字:横屏画布尺寸与绘制,首页长按保存和全屏页共用
const FONT_SIZE = 60;

function getWindowSize() {
  // getWindowInfo 是新接口,旧基础库回退到 getSystemInfoSync
  const info = typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync();
  return { width: info.windowWidth, height: info.windowHeight };
}

// 横屏画布尺寸:宽取长边,高取短边
function getLandscapeSize() {
  const { width, height } = getWindowSize();
  return { width: Math.max(width, height), height: Math.min(width, height) };
}

function isPunctuation(char) {
  const punctuations = ['，', '。', '！', '？', '；', '：', '、', ',', '.', '!', '?', ';', ':'];
  return punctuations.includes(char);
}

function splitTextIntoLines(text, maxCharsPerLine) {
  const lines = [];
  let currentLine = '';
  if (text.length <= maxCharsPerLine) return [text];

  for (let i = 0; i < text.length; i++) {
    currentLine += text[i];
    // 达到最大字符数,或在标点处且当前行足够长时换行
    if (currentLine.length >= maxCharsPerLine ||
        (i < text.length - 1 && isPunctuation(text[i]) && currentLine.length > maxCharsPerLine * 0.7)) {
      lines.push(currentLine);
      currentLine = '';
    }
  }
  if (currentLine.length > 0) lines.push(currentLine);
  return lines;
}

// 只负责绘制,ctx.draw() 由调用方决定
function drawTextToCanvas(ctx, options) {
  const { width, height, text, bgColor, textColor, fontSize = FONT_SIZE } = options;

  ctx.setFillStyle(bgColor);
  ctx.fillRect(0, 0, width, height);

  ctx.setFillStyle(textColor);
  ctx.setTextAlign('center');
  ctx.setTextBaseline('middle');
  ctx.setFontSize(fontSize);

  const maxCharsPerLine = Math.floor(width * 0.9 / (fontSize * 0.6));
  const lines = splitTextIntoLines(text, maxCharsPerLine);
  const lineHeight = fontSize * 1.4;
  const startY = (height - lines.length * lineHeight) / 2 + lineHeight / 2;

  lines.forEach((line, index) => {
    ctx.fillText(line, width / 2, startY + index * lineHeight);
  });
}

module.exports = { FONT_SIZE, getWindowSize, getLandscapeSize, drawTextToCanvas };
