const { getLandscapeSize, drawTextToCanvas } = require('../../utils/textImage');

const STORAGE_KEY = 'TEXT_FULLSCREEN_CONFIG';

Page({
  data: {
    text: "",
    bgColor: "#000000",
    textColor: "#ffffff",
    canvasWidth: 0,
    canvasHeight: 0,
    tempFilePath: "",
    fontSize: 60, // 默认字体大小
    scale: 1, // 缩放比例
    lastTouchEnd: 0, // 用于防止双击误触
    isGenerating: false, // 防止重复生成
    showTips: true, // 显示提示操作
  },

  onLoad(options) {
    // 文案不通过 URL 传递(可能超长),优先用本地草稿
    const cache = wx.getStorageSync(STORAGE_KEY) || {};
    this.setData({
      text: decodeURIComponent(options.text || "") || cache.text || "",
      bgColor: decodeURIComponent(options.bgColor || "") || cache.bgColor || "#000000",
      textColor: decodeURIComponent(options.textColor || "") || cache.textColor || "#ffffff",
    });
    
    this.getCanvasSize();

    setTimeout(() => {
      this.setData({showTips:false});
    }, 1700);

  },

  onShow() {
    if (wx.setScreenOrientation) {
      wx.setScreenOrientation({
        orientation: "landscape"
      });
    }
  },

  onUnload() {
    if (wx.setScreenOrientation) {
      wx.setScreenOrientation({
        orientation: "portrait"
      });
    }
  },

  // 自定义导航没有原生返回,给老人一个明显的返回入口
  onBack() {
    wx.navigateBack({
      fail() { wx.switchTab({ url: '/pages/text/index' }); }
    });
  },

// 获取横屏画布尺寸
getCanvasSize() {
  const { width, height } = getLandscapeSize();
  this.setData({ canvasWidth: width, canvasHeight: height });

  // 延迟执行绘制，确保布局已完成
  setTimeout(() => {
    this.drawCanvas();
  }, 300);
},

  // 触摸开始事件
  onTouchStart(e) {
    const touches = e.touches;
    
    // 单指触摸 - 开始长按计时
    if (touches.length === 1) {
      this.longPressTimer = setTimeout(() => {
        this.handleLongPress();
      }, 800); // 800毫秒长按
      
      this.touchStartX = touches[0].clientX;
      this.touchStartY = touches[0].clientY;
    }
    
    // 双指触摸 - 记录初始距离
    if (touches.length === 2) {
      this.startDistance = this.getDistance(touches[0], touches[1]);
      this.startScale = this.data.scale;
      clearTimeout(this.longPressTimer); // 双指时取消长按
    }
  },

  // 触摸移动事件
  onTouchMove(e) {
    const touches = e.touches;
    
    // 单指移动 - 取消长按
    if (touches.length === 1) {
      const currentX = touches[0].clientX;
      const currentY = touches[0].clientY;
      const moveDistance = Math.sqrt(
        Math.pow(currentX - this.touchStartX, 2) + 
        Math.pow(currentY - this.touchStartY, 2)
      );
      
      // 如果移动距离超过阈值，取消长按
      if (moveDistance > 10) {
        clearTimeout(this.longPressTimer);
      }
    }
    
    // 双指缩放
    if (touches.length === 2) {
      const currentDistance = this.getDistance(touches[0], touches[1]);
      const scale = this.startScale * (currentDistance / this.startDistance);
      
      // 限制缩放范围
      const newScale = Math.max(0.5, Math.min(3, scale));
      const newFontSize = Math.round(60 * newScale);
      
      this.setData({
        scale: newScale,
        fontSize: newFontSize
      });
      
      this.drawCanvas();
    }
  },

  // 触摸结束事件
  onTouchEnd(e) {
    clearTimeout(this.longPressTimer);
    
    // 防止双击误触
    const currentTime = new Date().getTime();
    if (currentTime - this.data.lastTouchEnd < 300) {
      return;
    }
    this.setData({ lastTouchEnd: currentTime });
  },

  // 计算两点距离
  getDistance(touch1, touch2) {
    const dx = touch1.clientX - touch2.clientX;
    const dy = touch1.clientY - touch2.clientY;
    return Math.sqrt(dx * dx + dy * dy);
  },

  // 长按处理
  handleLongPress() {
    if (this.data.isGenerating) return;

    this.setData({ isGenerating: true });

    // 延迟一下确保canvas绘制完成
    setTimeout(() => {
      wx.getSetting({
        success: res => {
          const auth = res.authSetting['scope.writePhotosAlbum'];
          if (auth === true) {
            this.startGenerate();
          } else if (auth === false) {
            // 之前拒绝过,引导去设置页
            wx.showModal({
              title: '提示',
              content: '需要您授权保存图片到相册，是否去设置开启？',
              success: modalRes => {
                if (!modalRes.confirm) {
                  this.cancelGenerate();
                  return;
                }
                wx.openSetting({
                  success: settingRes => {
                    if (settingRes.authSetting['scope.writePhotosAlbum']) this.startGenerate();
                    else this.cancelGenerate();
                  },
                  fail: () => this.cancelGenerate()
                });
              }
            });
          } else {
            // 从未申请过
            wx.authorize({
              scope: 'scope.writePhotosAlbum',
              success: () => this.startGenerate(),
              fail: () => {
                this.cancelGenerate();
                wx.showToast({ title: '授权失败', icon: 'none' });
              }
            });
          }
        },
        fail: () => {
          this.cancelGenerate();
          wx.showToast({ title: '无法获取权限状态', icon: 'none' });
        }
      });
    }, 100);
  },

  // 授权通过后再显示 loading,避免取消授权时遮罩卡住页面
  startGenerate() {
    wx.showLoading({ title: '生成图片中...', mask: true });
    this.generateImage();
  },

  cancelGenerate() {
    this.setData({ isGenerating: false });
  },

 // 绘制canvas
drawCanvas() {
  const ctx = wx.createCanvasContext('shareCanvas', this);
  const { canvasWidth, canvasHeight, text, bgColor, textColor, fontSize } = this.data;

  drawTextToCanvas(ctx, {
    width: canvasWidth,
    height: canvasHeight,
    text,
    bgColor,
    textColor,
    fontSize
  });

  ctx.draw(false);
},

  // 生成图片
  generateImage() {
    wx.canvasToTempFilePath({
      canvasId: 'shareCanvas',
      success: (res) => {
        this.setData({
          tempFilePath: res.tempFilePath
        });
        
        this.saveToAlbum();
      },
      fail: (err) => {
        console.error('图片生成失败:', err);
        wx.hideLoading();
        wx.showToast({
          title: '图片生成失败',
          icon: 'none'
        });
        this.setData({ isGenerating: false });
      }
    }, this);
  },

  // 保存图片到相册
  saveToAlbum() {
    wx.saveImageToPhotosAlbum({
      filePath: this.data.tempFilePath,
      success: () => {
        wx.hideLoading();
        wx.showToast({
          title: '图片已保存到相册',
          icon: 'success',
          duration: 2000
        });
        this.setData({ isGenerating: false });
      },
      fail: (err) => {
        console.error('保存失败:', err);
        wx.hideLoading();
        
        if (err.errMsg.includes('auth deny') || err.errMsg.includes('auth denied')) {
          this.showAuthDialog();
        } else {
          wx.showToast({
            title: '保存失败',
            icon: 'none'
          });
        }
        this.setData({ isGenerating: false });
      }
    });
  },

  // 显示授权对话框
  showAuthDialog() {
    wx.showModal({
      title: '需要相册权限',
      content: '保存图片需要访问您的相册权限，请在设置中开启权限',
      confirmText: '去设置',
      success: (res) => {
        if (res.confirm) {
          wx.openSetting({
            success: (settingRes) => {
              if (settingRes.authSetting['scope.writePhotosAlbum']) {
                wx.showToast({
                  title: '权限已开启',
                  icon: 'success'
                });
              }
            }
          });
        }
      }
    });
  }
});
