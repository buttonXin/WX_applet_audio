const player = wx.createInnerAudioContext();
const fs = wx.getFileSystemManager();
const REC_PREFIX = `${wx.env.USER_DATA_PATH}/rec_`;

Page({
  data: {
    list: [],
    maxNameLength: 50 // 名字最大长度
  },

  onShow() { this.refresh(); },

  onHide() { player.pause(); },

  onUnload() { player.stop(); },

  refresh() {
    const list = wx.getStorageSync('favList') || [];
    this.setData({ list });
  },

  findById(id) { return this.data.list.find(i => String(i.id) === String(id)); },

  onPlay(e) {
    const item = this.findById(e.currentTarget.dataset.id);
    if (!item) return;
    player.src = item.path;
    player.play();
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
          this.setData({ list });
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
