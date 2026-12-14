
const STORAGE_KEY = "TEXT_FULLSCREEN_CONFIG";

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
    wx.navigateTo({
      url: `/pages/text/fullscreen?text=${encodeURIComponent(this.data.text)}&bgColor=${encodeURIComponent(this.data.bgColor)}&textColor=${encodeURIComponent(this.data.textColor)}`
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
