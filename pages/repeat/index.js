const audio = wx.createInnerAudioContext();

Page({
  data: {
    list: [],
    recordNames: [],
    current: null,
    currentName: '',
    playing: false,
    loop: false,
    speed: 1,
    progress: 0,
    currentTime: '00:00',
    duration: '00:00',
    abMode: false,
    pointA: null,
    pointB: null
  },
  onLoad() {
    // 监听器只在页面加载时注册一次,避免每次切换录音都叠加回调
    this._onTimeUpdate = () => {
      const dur = audio.duration || 0;
      const cur = audio.currentTime || 0;
      const progress = dur ? Math.min(100, (cur / dur) * 100) : 0;
      this.setData({ currentTime: this.fmt(cur), duration: this.fmt(dur), progress });
      if (this.data.abMode && this.data.pointB && cur >= this.data.pointB) {
        audio.seek(this.data.pointA || 0);
      }
    };
    this._onEnded = () => this.setData({ playing: false });
    this._onError = err => {
      console.error('播放出错:', err);
      this.setData({ playing: false });
      wx.showToast({ title: '播放失败，请重新选择录音', icon: 'none' });
    };
    audio.onTimeUpdate(this._onTimeUpdate);
    audio.onEnded(this._onEnded);
    audio.onError(this._onError);
  },
  onShow() { this.loadFavs(); },
  onUnload() {
    audio.stop();
    if (this._onTimeUpdate) audio.offTimeUpdate(this._onTimeUpdate);
    if (this._onEnded) audio.offEnded(this._onEnded);
    if (this._onError) audio.offError(this._onError);
     // 重置页面数据到初始状态
  this.setData({
    playing: false,
    currentTime: '00:00',
    duration: '00:00',
  });
  },
  onHide() {
      // 停止音频播放并重置音频上下文
  audio.stop();
  
  // 重置页面数据到初始状态
  this.setData({
    playing: false,
    currentTime: '00:00',
    duration: '00:00',
  });
  },

  loadFavs() {
    const list = wx.getStorageSync('favList') || [];
    const size = list.length;
    console.log("list = "+ size)
    if(size===0){
      wx.showModal({
        title: '提示',
        content: '请先收藏后，再选择复读机！',
        showCancel: false,
        confirmText: '确认', 
        success(res) {
          // 用户点击确认按钮后的回调
          if (res.confirm) {
            // 复读机现在从首页进入,返回首页即可;没有上一页时兜底切到录音 tab
            wx.navigateBack({
              fail() {
                wx.switchTab({ url: '/pages/record_cloud/index' });
              }
            });
          }
        },
      });
    }
    this.setData({ list, recordNames: list.map(i => i.name) });
  },

  onPick(e) {
    const size = this.data.list.length;
    console.log("list = "+ size)
    const idx = Number(e.detail.value);
    const item = this.data.list[idx];
    if (!item) return;
    this.bindAudio(item);
  },
  bindAudio(item) {
    audio.stop();
    audio.src = item.path;
    audio.loop = this.data.loop;
    audio.playbackRate = this.data.speed;
    this.setData({ current: item, currentName: item.name, playing: false, progress: 0, currentTime: '00:00', duration: '00:00' });
  },
  fmt(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(Math.floor(sec % 60)).padStart(2, '0');
    return `${m}:${s}`;
  },
  onPlay() {
    if (!this.data.current) return wx.showToast({ title: '先选择录音', icon: 'none' });
    if (this.data.playing) {
      audio.pause();
      this.setData({ playing: false });
    } else {
      audio.play();
      this.setData({ playing: true });
    }
  },
  onToggleLoop() {
    const loop = !this.data.loop;
    audio.loop = loop;
    this.setData({ loop });
  },
  onSpeedChange(e) {
    const speed = Number(e.detail.value);
    audio.playbackRate = speed;
    this.setData({ speed });
  },
  onSetAB() {
    const cur = audio.currentTime || 0;
    if (!this.data.pointA) {
      this.setData({ pointA: cur, abMode: false });
      wx.showToast({ title: '已设置 A 点', icon: 'none' });
    } else if (!this.data.pointB) {
      if (cur <= this.data.pointA) return wx.showToast({ title: 'B 点需大于 A 点', icon: 'none' });
      this.setData({ pointB: cur, abMode: true });
      wx.showToast({ title: 'A-B 循环开启', icon: 'none' });
    }
  },
  onClearAB() { this.setData({ pointA: null, pointB: null, abMode: false }); },

});
