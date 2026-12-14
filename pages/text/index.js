
const STORAGE_KEY = "TEXT_FULLSCREEN_CONFIG";

// 「长按可直接保存图片」提示只显示一次
const SAVE_HINT_KEY = 'textSaveHintShownV1';

Page({
  data: {
    text: "",
    showColor: true, // 显示颜色
    bgColor: "#000000",
    textColor: "#ffffff",
    focus: false,

    bgColors: [
      "#000000", "#ffffff", "#ff3b30", "#34c759", "#007aff",
      "#ffcc00", "#af52de", "#00c7be", "#444444", "#f5f5f5"
    ],

    textColors: [
      "#ffffff", "#000000", "#ff3b30", "#34c759", "#007aff",
      "#ffcc00", "#af52de", "#00c7be", "#333333", "#999999"
    ],
    canvasWidth: 0, // 长按保存用的隐藏画布尺寸
    canvasHeight: 0,
    showSaveHint: false,
    showModalStatus: false // 控制弹窗显示的状态
  },

  onLoad() {
    const cache = wx.getStorageSync(STORAGE_KEY);
    if (cache) {
      this.setData({
        showColor: typeof cache.showColor === 'boolean' ? cache.showColor : true,
        bgColor: cache.bgColor || "#000000",
        textColor: cache.textColor || "#ffffff",
      });
    }

    this.initSaveCanvas();
    this.showSaveHintOnce();
  },

  // 画布按横屏尺寸创建,与「全屏显示」页保存的图片保持一致
  initSaveCanvas() {
    const info = wx.getSystemInfoSync();
    this.setData({
      canvasWidth: Math.max(info.windowWidth, info.windowHeight),
      canvasHeight: Math.min(info.windowWidth, info.windowHeight)
    });
  },

  showSaveHintOnce() {
    if (wx.getStorageSync(SAVE_HINT_KEY)) return;
    wx.setStorageSync(SAVE_HINT_KEY, true);
    this.setData({ showSaveHint: true });
  },

  onHide() {
    // 离开页面时清掉 focus,否则从全屏页回来再点输入框不会重新弹键盘
    if (this.data.focus) this.setData({ focus: false });
  },

  saveConfig() {
    // showColor 也要一起写回,否则改颜色会把「隐藏配色」的设置冲掉
    wx.setStorageSync(STORAGE_KEY, {
      showColor: this.data.showColor,
      bgColor: this.data.bgColor,
      textColor: this.data.textColor,
    });
  },

  focusInput() {
    // 点击输入框区域就弹键盘
    this.setData({ focus: true });

    // 防止 focus 被系统吞掉（部分机型需要延迟）
    setTimeout(() => {
      this.setData({ focus: true });
    }, 50);
  },

  onInput(e) {
    this.setData({
      text: e.detail.value
    });

    this.saveConfig();
  },

  onBgColorSelect(e) {
    this.setData({
      bgColor: e.currentTarget.dataset.color
    });

    this.saveConfig();
  },

  onTextColorSelect(e) {
    this.setData({
      textColor: e.currentTarget.dataset.color
    });

    this.saveConfig();
  },

  onFullscreen() {
    // 长按保存时可能同时触发 tap,忽略这一次,避免误跳全屏
    if (this._suppressTap) return;
    wx.navigateTo({
      url: `/pages/text/fullscreen?text=${encodeURIComponent(this.data.text)}&bgColor=${encodeURIComponent(this.data.bgColor)}&textColor=${encodeURIComponent(this.data.textColor)}`
    });
  },

  // 长按「全屏显示」:不跳转,直接把当前文案保存成图片
  onSaveImage() {
    this._suppressTap = true;
    setTimeout(() => { this._suppressTap = false; }, 800);

    const text = (this.data.text || '').trim();
    if (!text) {
      wx.showToast({ title: '请先输入文字', icon: 'none' });
      return;
    }
    if (this._saving) return;
    this._saving = true;

    this.ensureAlbumAuth(() => this.drawAndSave());
  },

  // 先确认相册权限,授权后再绘制保存
  ensureAlbumAuth(onReady) {
    wx.getSetting({
      success: res => {
        const auth = res.authSetting['scope.writePhotosAlbum'];
        if (auth === true) {
          onReady();
          return;
        }
        if (auth === false) {
          // 之前拒绝过,只能引导去设置页开启
          wx.showModal({
            title: '需要相册权限',
            content: '保存图片需要访问您的相册权限，请在设置中开启权限',
            confirmText: '去设置',
            success: r => {
              if (!r.confirm) {
                this._saving = false;
                return;
              }
              wx.openSetting({
                success: s => {
                  if (s.authSetting['scope.writePhotosAlbum']) onReady();
                  else this._saving = false;
                },
                fail: () => { this._saving = false; }
              });
            }
          });
          return;
        }
        // 从未申请过
        wx.authorize({
          scope: 'scope.writePhotosAlbum',
          success: () => onReady(),
          fail: () => {
            this._saving = false;
            wx.showToast({ title: '未授权，无法保存', icon: 'none' });
          }
        });
      },
      fail: () => { this._saving = false; }
    });
  },

  drawAndSave() {
    const { canvasWidth: width, canvasHeight: height, text, bgColor, textColor } = this.data;
    const fontSize = 60;
    const ctx = wx.createCanvasContext('saveCanvas', this);

    ctx.setFillStyle(bgColor);
    ctx.fillRect(0, 0, width, height);

    ctx.setFillStyle(textColor);
    ctx.setTextAlign('center');
    ctx.setTextBaseline('middle');
    ctx.setFontSize(fontSize);

    const maxCharsPerLine = Math.floor(width * 0.9 / (fontSize * 0.6));
    const lines = this.splitTextIntoLines(text, maxCharsPerLine);
    const lineHeight = fontSize * 1.4;
    const startY = (height - lines.length * lineHeight) / 2 + lineHeight / 2;

    lines.forEach((line, index) => {
      ctx.fillText(line, width / 2, startY + index * lineHeight);
    });

    ctx.draw(false, () => {
      wx.showLoading({ title: '保存图片中...', mask: true });
      wx.canvasToTempFilePath({
        canvasId: 'saveCanvas',
        success: res => this.saveToAlbum(res.tempFilePath),
        fail: () => {
          wx.hideLoading();
          this._saving = false;
          wx.showToast({ title: '图片生成失败', icon: 'none' });
        }
      }, this);
    });
  },

  splitTextIntoLines(text, maxCharsPerLine) {
    const lines = [];
    let currentLine = '';
    if (text.length <= maxCharsPerLine) return [text];

    for (let i = 0; i < text.length; i++) {
      currentLine += text[i];
      if (currentLine.length >= maxCharsPerLine ||
          (i < text.length - 1 && this.isPunctuation(text[i]) && currentLine.length > maxCharsPerLine * 0.7)) {
        lines.push(currentLine);
        currentLine = '';
      }
    }
    if (currentLine.length > 0) lines.push(currentLine);
    return lines;
  },

  isPunctuation(char) {
    const punctuations = ['，', '。', '！', '？', '；', '：', '、', ',', '.', '!', '?', ';', ':'];
    return punctuations.includes(char);
  },

  saveToAlbum(tempFilePath) {
    wx.saveImageToPhotosAlbum({
      filePath: tempFilePath,
      success: () => {
        wx.hideLoading();
        this._saving = false;
        wx.showToast({ title: '已保存到相册', icon: 'success' });
      },
      fail: err => {
        wx.hideLoading();
        this._saving = false;
        const msg = String((err && err.errMsg) || '');
        if (msg.includes('auth')) this.showAuthDialog();
        else wx.showToast({ title: '保存失败', icon: 'none' });
      }
    });
  },

  showAuthDialog() {
    wx.showModal({
      title: '需要相册权限',
      content: '保存图片需要访问您的相册权限，请在设置中开启权限',
      confirmText: '去设置',
      success: res => {
        if (res.confirm) wx.openSetting();
      }
    });
  },

  // 显示弹窗
  showModal: function () {
    this.setData({
      showModalStatus: true
    });
  },

  // 隐藏弹窗（点击遮罩层或按钮外区域可触发）
  hideModal: function () {
    this.setData({
      showModalStatus: false
    });
  },
  
  showClock: function () {
    wx.navigateTo({
      url: `/pages/text/clock?text=${encodeURIComponent(this.data.text)}&bgColor=${encodeURIComponent(this.data.bgColor)}&textColor=${encodeURIComponent(this.data.textColor)}`
    });
  },

  showColor(e) {
    this.setData({
      showColor: e.detail.value
    });
    this.saveConfig();
  },

  showFeature: function () {
    wx.navigateTo({
      url: `/pages/text/help`
    });
  },
  
});
