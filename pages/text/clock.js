const weekMap = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']

Page({
  data: {
    dateText: '',
    bgColor: "#000000",
    textColor: "#ffffff",
    timeText: '',
    secondAngle: 0,

    showPanel: false,
    is24Hour: true,
    antiBurnIn: true,
    keepScreenOn: true,

    offsetX: 0,
    offsetY: 0,

    batteryPercent: 100,
    showBattery: true,
  },

  timer: null,
  burnTimer: null,
  batteryTimer: null,

  onLoad(options) {
    this.setData({
      text: decodeURIComponent(options.text || ""),
      bgColor: decodeURIComponent(options.bgColor || "#000000"),
      textColor: decodeURIComponent(options.textColor || "#ffffff"),
    });
    this.updateTime()
    this.updateBattery()

    wx.showToast({
      title: '长按设置功能',
      icon: 'none'
    });
  },

  onShow() {
    if (this.data.keepScreenOn) {
      wx.setKeepScreenOn({ keepScreenOn: true })
    }

    this.startClock()
    this.startAntiBurnIn()
    this.startBatteryWatcher()
  },

  onHide() {
    this.stopClock()
    this.stopAntiBurnIn()
    this.stopBatteryWatcher()
    // 离开时钟页必须关掉常亮,否则会一直耗电
    wx.setKeepScreenOn({ keepScreenOn: false })
  },

  onUnload() {
    this.stopClock()
    this.stopAntiBurnIn()
    this.stopBatteryWatcher()
    wx.setKeepScreenOn({ keepScreenOn: false })
  },

  // 自定义导航没有原生返回,给老人一个明显的返回入口
  onBack() {
    wx.navigateBack({
      fail() { wx.switchTab({ url: '/pages/text/index' }); }
    });
  },

  // =========================
  // 长按显示/隐藏面板
  // =========================
  onLongPress() {
    this.setData({ showPanel: !this.data.showPanel })
  },

  // =========================
  // 电量切换
  // =========================
  onShowBattery(e) {
    this.setData({ showBattery: e.detail.value }, () => {
      this.updateTime()
    })
  },

  onToggleAntiBurnIn(e) {
    const enabled = e.detail.value
    this.setData({ antiBurnIn: enabled })

    if (enabled) {
      this.startAntiBurnIn()
    } else {
      this.stopAntiBurnIn()
      this.setData({ offsetX: 0, offsetY: 0 })
    }
  },

  onToggleKeepScreenOn(e) {
    const enabled = e.detail.value
    this.setData({ keepScreenOn: enabled })

    wx.setKeepScreenOn({
      keepScreenOn: enabled
    })
  },

  // =========================
  // 时钟逻辑：对齐系统秒
  // =========================
  startClock() {
    const tick = () => {
      this.updateTime()

      const now = Date.now()
      const delay = 1000 - (now % 1000)

      this.timer = setTimeout(tick, delay)
    }

    tick()
  },

  stopClock() {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  },

  updateTime() {
    const now = new Date()

    const year = now.getFullYear()
    const month = String(now.getMonth() + 1).padStart(2, '0')
    const day = String(now.getDate()).padStart(2, '0')

    let hour = now.getHours()
    const minute = String(now.getMinutes()).padStart(2, '0')
    const second = String(now.getSeconds()).padStart(2, '0')

    const week = weekMap[now.getDay()]

    let timeText = ''

    if (this.data.is24Hour) {
      const hh = String(hour).padStart(2, '0')
      timeText = `${hh}:${minute}:${second}`
    } else {
      const isPM = hour >= 12
      hour = hour % 12
      if (hour === 0) hour = 12

      const hh = String(hour).padStart(2, '0')
      const ampm = isPM ? 'PM' : 'AM'

      // ✅ 12小时制必须一行显示
      timeText = `${hh}:${minute}:${second} ${ampm}`
    }

    // 秒针角度
    const secondAngle = now.getSeconds() * 6

    this.setData({
      dateText: `${year}-${month}-${day} ${week}`,
      timeText,
      secondAngle
    })
  },

  // =========================
  // OLED 防烧屏漂移（小幅度 + 更平滑）
  // =========================
  startAntiBurnIn() {
    if (!this.data.antiBurnIn) return
    if (this.burnTimer) return

    this.burnTimer = setInterval(() => {
      // 漂移幅度更小更自然
      const offsetX = Math.floor(Math.random() * 20) - 10 // -10~10
      const offsetY = Math.floor(Math.random() * 20) - 10

      this.setData({ offsetX, offsetY })
    }, 25000) // 25秒漂移一次更舒服
  },

  stopAntiBurnIn() {
    if (this.burnTimer) {
      clearInterval(this.burnTimer)
      this.burnTimer = null
    }
  },

  // =========================
  // 电量显示
  // =========================
  updateBattery() {
    try {
      const res = wx.getBatteryInfoSync()
      // level: 0~100
      if (res && typeof res.level === 'number') {
        this.setData({ batteryPercent: res.level })
      }
    } catch (e) {
      console.error('获取电量失败', e)
    }
  },

  startBatteryWatcher() {
    if (this.batteryTimer) return

    // 电量不用频繁刷新，60秒一次足够
    this.batteryTimer = setInterval(() => {
      this.updateBattery()
    }, 60000)
  },

  stopBatteryWatcher() {
    if (this.batteryTimer) {
      clearInterval(this.batteryTimer)
      this.batteryTimer = null
    }
  }
})
