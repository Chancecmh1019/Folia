import React from 'react';
import { hideAppSplash } from '../utils/appSplash';

// src/components/AppSplashGate.tsx
// 包在根元件樹外層：首幀掛載完成後（useEffect 在瀏覽器繪製之後觸發）移除首屏載入遮罩，
// 保證遮罩淡出時下面已經是渲染好的介面，而不是空白。

const AppSplashGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    React.useEffect(() => {
        hideAppSplash();
    }, []);

    return <>{children}</>;
};

export default AppSplashGate;
