const player = wx.createInnerAudioContext();
const fs = wx.getFileSystemManager();
const REC_PREFIX = `${wx.env.USER_DATA_PATH}/rec_`;

Page({
  data: {
    list: [],
    maxNameLength: 50, // 名字最大长度
    playingId: null,
    paused: false
  },

  onLoad() {
    this._onEnded = () => this.setData({ playingId: null, paused: false });
    this._onError = err => {
      console.error('播放出错:', err);
      this.setData({ playingId: null, paused: false });
      wx.showToast({ title: '播放失败，请重新录制', icon: 'none' });
    };
    player.onEnded(this._onEnded);
    player.onError(this._onError);
  },

  onShow() { this.refresh(); },

  onHide() {
    if (this.data.playingId) {
      player.pause();
      this.setData({ paused: true });
    }
  },

  onUnload() {
    player.stop();
    if (this._onEnded) player.offEnded(this._onEnded);
    if (this._onError) player.offError(this._onError);
  },

  refresh() {
    const list = wx.getStorageSync('favList') || [];
    this.setData({ list });
  },

  findById(id) { return this.data.list.find(i => String(i.id) === String(id)); },

  onGoRecord() {
    wx.navigateBack({
      fail() { wx.switchTab({ url: '/pages/record_cloud/index' }); }
    });
  },

  onPlay(e) {
    const id = e.currentTarget.dataset.id;
    const item = this.findById(id);
    if (!item) return;

    // 同一条录音:在播放 / 暂停之间切换
    if (this.data.playingId === id) {
      if (this.data.paused) {
        player.play();
        this.setData({ paused: false });
      } else {
        player.pause();
        this.setData({ paused: true });
      }
      return;
    }

    // 切换到另一条录音
    player.src = item.path;
    player.play();
    this.setData({ playingId: id, paused: false });
  },

  onRename(e) {
    const item = this.findById(e.currentTarget.dataset.id);
    const maxNameLength = this.data.maxNameLength;
    if (!item) return;
    wx.showModal({
      title: '重命名',
      editable: true,
      placeholderText: item.name,
      success: res => {
        if (res.confirm && res.content) {
          let newName = res.content.trim();
          // 限制长度
          if (newName.length > maxNameLength) {
            newName = newName.substring(0, maxNameLength);
            wx.showToast({
              title: `名称已截取为${maxNameLength}字`,
              icon: 'none'
            });
          }
          const list = this.data.list.map(i => i.id === item.id ? { ...i, name: newName } : i);
          wx.setStorageSync('favList', list);
          this.setData({ list });

          // 同步「上次录音」里的名字,录音页 onShow 会重新读取
          const last = wx.getStorageSync('lastRecord');
          if (last && String(last.id) === String(item.id)) {
            wx.setStorageSync('lastRecord', { ...last, name: newName });
          }
        }
      }
    });
  },

  onRemove(e) {
    const id = e.currentTarget.dataset.id;
    const item = this.findById(id);
    wx.showModal({
      title: '删除收藏',
      content: '确定删除吗？',
      success: res => {
        if (res.confirm) {
          const list = this.data.list.filter(i => String(i.id) !== String(id));
          wx.setStorageSync('favList', list);
          this.setData({ list, playingId: null, paused: false });
          player.stop();
          this.removeFileIfUnused(item);
        }
      }
    });
  },

  // 删除收藏时清理持久化文件;仍被「上次录音」引用则保留
  removeFileIfUnused(item) {
    if (!item || !item.path || item.path.indexOf(REC_PREFIX) !== 0) return;
    const last = wx.getStorageSync('lastRecord');
    if (last && String(last.id) === String(item.id)) return;
    fs.unlink({ filePath: item.path, fail: () => {} });
  }
});
