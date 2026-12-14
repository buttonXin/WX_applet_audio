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
    this.setData({
      text: decodeURIComponent(options.text || ""),
      bgColor: decodeURIComponent(options.bgColor || "#000000"),
      textColor: decodeURIComponent(options.textColor || "#ffffff"),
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

// 获取横屏画布尺寸（优化版本）
getCanvasSize() {
  const systemInfo = wx.getSystemInfoSync();
  
  // 使用windowHeight和windowWidth，因为它们不包含导航栏
  let canvasWidth, canvasHeight;
  
  if (systemInfo.windowWidth > systemInfo.windowHeight) {
    // 已经是横屏
    canvasWidth = systemInfo.windowWidth;
    canvasHeight = systemInfo.windowHeight;
  } else {
    // 竖屏状态，交换宽高
    canvasWidth = systemInfo.windowHeight;
    canvasHeight = systemInfo.windowWidth;
  }
  
  this.setData({
    canvasWidth,
    canvasHeight
  });
  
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
    
    wx.showLoading({
      title: '生成图片中...',
      mask: true
    });
    
    // 延迟一下确保canvas绘制完成
    setTimeout(() => {

       // 1. 检查授权状态
    wx.getSetting({
      success: (res) => {
        const authSetting = res.authSetting;
        // 判断授权状态，注意要用中括号语法[2](@ref)
        if (authSetting['scope.writePhotosAlbum'] === true) {
          // 情况1：用户已授权，直接保存
          this.generateImage();
        } else if (authSetting['scope.writePhotosAlbum'] === false) {
          // 情况2：用户之前已拒绝授权，需引导至设置页手动开启[4,7](@ref)
          wx.showModal({
            title: '提示',
            content: '需要您授权保存图片到相册，是否去设置开启？',
            success: (modalRes) => {
              if (modalRes.confirm) {
                // 打开设置页面
                wx.openSetting({
                  success: (settingRes) => {
                    // 用户在设置页操作后返回，检查是否开启了权限
                    if (settingRes.authSetting['scope.writePhotosAlbum']) {
                      this.generateImage();
                    }
                  }
                });
              }
            }
          });
        } else {
          // 情况3：未请求过授权，首次请求[6](@ref)
          wx.authorize({
            scope: 'scope.writePhotosAlbum',
            success: () => {
              // 用户同意授权
              this.generateImage();
            },
            fail: () => {
              // 用户拒绝授权
              wx.showToast({ title: '授权失败', icon: 'none' });
            }
          });
        }
      }
    });
      
    }, 100);
  },


 // 绘制canvas
drawCanvas() {
  const ctx = wx.createCanvasContext('shareCanvas', this);
  const { canvasWidth, canvasHeight, text, bgColor, textColor, fontSize } = this.data;

  // 绘制背景
  ctx.setFillStyle(bgColor);
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  // 设置文字样式
  ctx.setFillStyle(textColor);
  ctx.setTextAlign('center');
  ctx.setTextBaseline('middle'); // 确保基线在中间
  ctx.setFontSize(fontSize);

  // 文字换行处理
  const maxCharsPerLine = Math.floor(canvasWidth * 0.9 / (fontSize * 0.6));
  const lines = this.splitTextIntoLines(text, maxCharsPerLine);
  
  const lineHeight = fontSize * 1.4; // 稍微减小行高
  const totalHeight = lines.length * lineHeight;
  
  // 更精确的垂直居中计算
  const startY = (canvasHeight - totalHeight) / 2 + lineHeight / 2;

  lines.forEach((line, index) => {
    // 确保每行文字在正确的位置
    const yPos = startY + index * lineHeight;
    ctx.fillText(line, canvasWidth / 2, yPos);
  });

  ctx.draw(false);
},

// 将文字分割成多行（优化版本）
splitTextIntoLines(text, maxCharsPerLine) {
  const lines = [];
  let currentLine = '';
  
  // 如果文字很短，不需要换行
  if (text.length <= maxCharsPerLine) {
    return [text];
  }
  
  // 按字符分割，但优先在标点符号处分行
  for (let i = 0; i < text.length; i++) {
    currentLine += text[i];
    
    // 如果达到最大字符数，或者遇到标点符号且当前行有一定长度
    if (currentLine.length >= maxCharsPerLine || 
        (i < text.length - 1 && this.isPunctuation(text[i]) && currentLine.length > maxCharsPerLine * 0.7)) {
      lines.push(currentLine);
      currentLine = '';
    }
  }
  
  // 添加最后一行
  if (currentLine.length > 0) {
    lines.push(currentLine);
  }
  
  return lines;
},

// 判断是否是标点符号（用于智能换行）
isPunctuation(char) {
  const punctuations = ['，', '。', '！', '？', '；', '：', '、', ',', '.', '!', '?', ';', ':'];
  return punctuations.includes(char);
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
