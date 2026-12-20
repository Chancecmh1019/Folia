import React from 'react';
import { useIsPresent } from 'framer-motion';
import { ACTIVE_GRID_ATTR, LEAVING_GRID_ATTR } from '../transitions/gridMorphContract';

// src/library/suites/grid/shared/ActiveGridMarker.tsx
// 把「我是不是當前那一層網格」寫進 DOM，供移形換影的測量讀取：它渲染一個不佔位置的
// 標記元素，帶著 data-folia-active-grid；**它的父元素**就是當前那一層（見 morphProbes 的
// activeGridRoot）。所以要把它直接放在網格根節點（或包含全部卡片與落點的容器）裡面。
//
// 為什麼是一個幾行的子元件，而不是在 GridView / ArtistGridView 的根節點上直接調
// useIsPresent()：那兩個元件都是上千行的樹（幾十張卡片、每張都有圖片和按鈕），而
// presence 上下文恰好在**退出動畫開始的那一幀**翻轉 —— 在根節點訂閱它，整個網格會在最不
// 該掉幀的時刻重渲染一次。訂閱關在這裡之後，翻轉只重渲染這個元件。
//
// 為什麼是渲染出來的元素，而不是在 effect 裡往根節點上寫屬性：轉場在「掛載這一頁的那次
// 提交」的 layout effect 裡量落點，標記必須那時就在。effect 寫屬性趕不上：被動 effect 在
// 提交之後才跑；layout effect 又跑在父元素的 ref 接上之前（子先於父），第一次掛載時拿不到
// 根節點。渲染出來的元素隨這次提交一起進 DOM，沒有先後問題。

//
// 這一層開始退出時，同一個元素換成 data-folia-leaving-grid：返回時要散開的是這一層的卡片
// （見 morphProbes 的 leavingGridRoot）。

const ActiveGridMarker: React.FC = () => (
    <span hidden aria-hidden="true" {...{ [useIsPresent() ? ACTIVE_GRID_ATTR : LEAVING_GRID_ATTR]: '' }} />
);

export default ActiveGridMarker;
