// app.js
const INTRO_KEY = 'appIntroShownV2';

App({
  onLaunch() {
    console.log('app launch');
  },

  onShow() {
    // 首次打开介绍三个 tab,只弹一次
    if (wx.getStorageSync(INTRO_KEY)) return;
    // 延迟一下,等首页渲染完成再弹,避免部分机型 showModal 不出现
    setTimeout(() => {
      if (wx.getStorageSync(INTRO_KEY)) return;
      wx.setStorageSync(INTRO_KEY, true);
      wx.showModal({
        title: '欢迎使用复读机',
        content: '录音后可以收藏、变速复读；「跟读」说完一句自动回放；「全屏文字」可放大文字并长按保存图片。',
        showCancel: false,
        confirmText: '知道了'
      });
    }, 600);
  },

  globalData: {}
});
