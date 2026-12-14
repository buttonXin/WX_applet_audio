const app = getApp();
const recorder = wx.getRecorderManager();
const player = wx.createInnerAudioContext();
const { hasConsent, openAgreement } = require('../../utils/voiceConsent');

// 微信 RecorderManager 单次录音时长上限为 600000ms(10分钟)，超出会导致录音失败
const MAX_DURATION = 10 * 60 * 1000;

// 录音临时文件重启后会失效，统一复制到 USER_DATA_PATH 持久保存
const fs = wx.getFileSystemManager();
const REC_DIR = wx.env.USER_DATA_PATH;
const REC_PREFIX = `${REC_DIR}/rec_`;
const REC_FILE_RE = /^rec_\d+\.mp3$/i;

function isPersistentPath(path) {
  return typeof path === 'string' && path.indexOf(REC_PREFIX) === 0;
}

const recOptions = {
  duration: MAX_DURATION, // 录音最大时长
  sampleRate: 16000,
  format: 'mp3',
  encodeBitRate: 96000,
  numberOfChannels: 1
};

function fmt(ms) {
  const sec = Math.floor(ms / 1000);
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function fmtStart(ts) {
  const d = new Date(ts);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

Page({
  data: {
    recording: false,
    durationMs: 0,
    durationText: '00:00',
    maxDuration: MAX_DURATION, // 用于页面显示
    timer: null,
    autoStopTimer: null,
    lastRecord: null,
    startAt: null,
    playing: false,
    maxNameLength: 50 // 名字最大长度
  },

  onShow() {
    // 从声纹协议页回来且已同意 -> 继续刚才被拦下的录音
    if (this.pendingConsentStart) {
      this.pendingConsentStart = false;
      if (hasConsent()) this.onStart();
      else wx.showToast({ title: '未同意声纹协议，无法录音', icon: 'none' });
    }

    // 收藏页改名后返回,同步最新的上次录音
    const last = wx.getStorageSync('lastRecord');
    if (last) this.setData({ lastRecord: this.withStartText(last) });
  },

  onHide() {
    // 切走页面时自动停止录音,避免后台继续录音
    if (this.data.recording) this.onStop();
    // 防止刚授权时的报错
    if (this.data.playing) {
      player.pause();
      this.setData({ playing: false });
    }
  },

  onLoad() {
    const last = wx.getStorageSync('lastRecord');
    if (last) this.setData({ lastRecord: this.withStartText(last) });

    // 清理崩溃/异常退出留下的、没有被引用的录音文件
    this.cleanupOrphanRecords();

    // 监听器保存引用,卸载时精确移除,避免页面重建后监听器叠加
    this._onRecStop = res => {
      // 清除所有定时器
      this.clearTimer();
      this.clearAutoStopTimer();

      // 录音异常结束（无临时文件或时长过短）时，不生成录音记录
      if (!res || !res.tempFilePath || this.data.durationMs < 1000) {
        this.setData({ recording: false, durationText: fmt(0), durationMs: 0, startAt: null });
        return;
      }

      const prev = this.data.lastRecord;
      const startedAt = this.data.startAt || Date.now();
      const record = this.withStartText({
        id: Date.now(),
        name: prev?.name || '新录音',
        duration: Math.round(this.data.durationMs / 1000),
        path: res.tempFilePath,
        startedAt
      });

      // 先把录音状态收起来,避免异步复制期间状态错乱
      this.setData({
        recording: false,
        durationText: fmt(0),
        durationMs: 0,
        timer: null,
        autoStopTimer: null,
        startAt: null
      });

      // 复制到持久目录后再写入 lastRecord
      this.persistRecording(record, saved => {
        wx.setStorageSync('lastRecord', saved);
        this.setData({ lastRecord: saved });
        this.cleanupPrevRecord(prev);
      });
    };

    this._onRecError = err => {
      console.error('录音出错:', err);
      this.clearTimer();
      this.clearAutoStopTimer();
      // 只在用户主动录音时提示，避免系统偶发错误在页面打开时弹窗
      if (this.data.recording) {
        this.setData({
          recording: false,
          durationMs: 0,
          durationText: fmt(0),
          startAt: null
        });
        wx.showToast({ title: '录音失败，请重试', icon: 'none' });
      }
    };

    this._onPlayerEnded = () => this.setData({ playing: false });
    this._onPlayerStop = () => this.setData({ playing: false });
    this._onPlayerError = err => {
      console.error('播放出错:', err);
      this.setData({ playing: false });
      wx.showToast({ title: '录音已失效，请重新录制', icon: 'none' });
    };

    recorder.onStop(this._onRecStop);
    recorder.onError(this._onRecError);
    player.onEnded(this._onPlayerEnded);
    player.onStop(this._onPlayerStop);
    player.onError(this._onPlayerError);
  },

  onUnload() {
    this.clearTimer();
    this.clearAutoStopTimer();
    player.stop();
    if (this._onRecStop) recorder.offStop(this._onRecStop);
    if (this._onRecError) recorder.offError(this._onRecError);
    if (this._onPlayerEnded) player.offEnded(this._onPlayerEnded);
    if (this._onPlayerStop) player.offStop(this._onPlayerStop);
    if (this._onPlayerError) player.offError(this._onPlayerError);
  },

  withStartText(rec) {
    const startedAtText = rec.startedAtText || (rec.startedAt ? fmtStart(rec.startedAt) : '--');
    return { ...rec, startedAtText };
  },

  // 把临时录音复制到 USER_DATA_PATH,重启后仍可播放
  persistRecording(record, done) {
    if (!record || !record.path || isPersistentPath(record.path)) {
      done(record);
      return;
    }
    const destPath = `${REC_PREFIX}${record.id}.mp3`;
    fs.copyFile({
      srcPath: record.path,
      destPath,
      success: () => done({ ...record, path: destPath }),
      fail: err => {
        console.error('录音持久化失败', err);
        // 复制失败时退回临时文件,本次启动内仍可播放
        done(record);
      }
    });
  },

  // 新录音替换上一次时,删除不再被收藏引用的旧文件
  cleanupPrevRecord(prev) {
    if (!prev || !isPersistentPath(prev.path)) return;
    const favs = wx.getStorageSync('favList') || [];
    if (favs.some(item => String(item.id) === String(prev.id))) return;
    fs.unlink({ filePath: prev.path, fail: () => {} });
  },

  // 清理崩溃/异常退出留下的、没有被收藏或上次录音引用的文件
  cleanupOrphanRecords() {
    const favs = wx.getStorageSync('favList') || [];
    const last = wx.getStorageSync('lastRecord');
    const keep = {};
    favs.forEach(item => { if (item && item.path) keep[item.path] = true; });
    if (last && last.path) keep[last.path] = true;

    fs.readdir({
      dirPath: REC_DIR,
      success: res => {
        (res.files || []).forEach(name => {
          if (!REC_FILE_RE.test(name)) return;
          const path = `${REC_DIR}/${name}`;
          if (!keep[path]) fs.unlink({ filePath: path, fail: () => {} });
        });
      },
      fail: () => {}
    });
  },

  startTimer() {
    this.clearTimer();
    const timer = setInterval(() => {
      const next = this.data.durationMs + 200;

      // 检查是否达到最大时长
      if (next >= MAX_DURATION) {
        this.setData({ durationMs: MAX_DURATION, durationText: fmt(MAX_DURATION) });
        // 达到最大时长，停止录音（由autoStopTimer处理，这里不重复调用）
        return;
      }

      this.setData({ durationMs: next, durationText: fmt(next) });
    }, 200);
    this.setData({ timer });
  },

  clearTimer() {
    if (this.data.timer) {
      clearInterval(this.data.timer);
    }
    this.setData({ timer: null });
  },

  setAutoStopTimer() {
    this.clearAutoStopTimer();
    const autoStopTimer = setTimeout(() => {
      if (this.data.recording) {
        wx.showToast({ title: '已达到最大录制时长', icon: 'none' });
        this.onStop();
      }
    }, MAX_DURATION);
    this.setData({ autoStopTimer });
  },

  clearAutoStopTimer() {
    if (this.data.autoStopTimer) {
      clearTimeout(this.data.autoStopTimer);
    }
    this.setData({ autoStopTimer: null });
  },

  stopPlayback() {
    player.stop();
    this.setData({ playing: false });
  },

  onStart() {
    this.stopPlayback();
    // 审核要求:采集声音前必须先取得《声纹授权协议》同意
    if (!hasConsent()) {
      this.pendingConsentStart = true;
      openAgreement();
      return;
    }
    wx.authorize({
      scope: 'scope.record',
      success: () => {
        this.setData({ startAt: Date.now() });
        this.startTimer();
        this.setAutoStopTimer();
        recorder.start(recOptions);
        this.setData({ recording: true });
      },
      fail() {
        // 授权失败，引导用户打开设置
        wx.showModal({
          title: '需要录音权限',
          content: '请前往设置开启录音权限，否则无法使用录音功能',
          confirmText: '去设置',
          success(res) {
            if (res.confirm) {
              wx.openSetting({
                success(settingRes) {
                  if (settingRes.authSetting['scope.record']) {
                    wx.showToast({ title: '权限已开启', icon: 'success' });
                  }
                }
              });
            }
          }
        });
      }
    });
  },

  onStop() {
    this.clearTimer();
    this.clearAutoStopTimer();
    recorder.stop();
  },

  onOpenAgreement() {
    wx.navigateTo({ url: '/pages/agreement/index' });
  },

  // 复读机 / 收藏已从 tabBar 移出,改为首页入口
  // 录音中跳走由 onHide 统一 onStop,这里不重复调用
  onGoRepeat() {
    wx.navigateTo({ url: '/pages/repeat/index' });
  },

  onGoFav() {
    wx.navigateTo({ url: '/pages/fav/index' });
  },

  onTogglePlay() {
    const last = this.data.lastRecord;
    if (!last) return wx.showToast({ title: '暂无录音', icon: 'none' });
    if (this.data.recording) this.onStop();
    if (this.data.playing) {
      this.stopPlayback();
    } else {
      player.src = last.path;
      player.play();
      this.setData({ playing: true });
    }
  },

  onRenameLast() {
    const last = this.data.lastRecord;
    const maxNameLength = this.data.maxNameLength;
    if (!last) return;
    wx.showModal({
      title: '重命名',
      editable: true,
      placeholderText: last.name,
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
          const updated = this.withStartText({ ...last, name: newName });
          wx.setStorageSync('lastRecord', updated);
          this.setData({ lastRecord: updated });

          // 同步收藏列表里的同名记录
          const favs = wx.getStorageSync('favList') || [];
          const idx = favs.findIndex(i => String(i.id) === String(updated.id));
          if (idx > -1) {
            favs[idx] = { ...favs[idx], name: newName };
            wx.setStorageSync('favList', favs);
          }
        }
      }
    });
  },

  onSave() {
    const last = this.data.lastRecord;
    if (!last) return wx.showToast({ title: '先录一段音', icon: 'none' });
    // 防止连点导致同一文件被复制两次
    if (this._savingFav) return;
    this._savingFav = true;

    // 兜底:旧数据或复制失败时,收藏前再尝试持久化一次
    this.persistRecording(last, saved => {
      this._savingFav = false;
      if (saved.path !== last.path) {
        wx.setStorageSync('lastRecord', saved);
        this.setData({ lastRecord: saved });
      }

      const favs = wx.getStorageSync('favList') || [];

      // 1. 查找同 id 的旧记录
      const oldItemIndex = favs.findIndex(item => String(item.id) === String(saved.id));

      // 2. 分场景处理
      if (oldItemIndex === -1) {
        // 未收藏过 → 直接添加
        favs.unshift({ ...saved, id: saved.id });
        wx.setStorageSync('favList', favs);
        wx.showToast({ title: '已收藏', icon: 'success' });
      } else {
        // 已收藏过 → 用最新录音覆盖名称等信息
        favs.splice(oldItemIndex, 1);
        favs.unshift({ ...saved, id: saved.id });
        wx.setStorageSync('favList', favs);
        wx.showToast({ title: '已更新收藏', icon: 'success' });
      }
    });
  }
});
