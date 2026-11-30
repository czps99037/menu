# 小吃店線上菜單＋預訂自取模板

每家店一個資料夾（例：`bobo/`），只需要三個檔案：
- `index.html`：照抄 `bobo/index.html`，改 `<title>`
- `shop.json`：店名、電話、地址、營業時間、LINE ID、顏色
- `menu.csv`：分類,品項,規格,價格,備註,適用（同品項多列＝不同規格；規格用「／」分隔＝同價選項；「適用」有填＝加料，顯示在符合的分類或品項底下，「-」開頭表示排除）

共用程式在 `assets/`，換店不改程式。

## 本機預覽
在專案根目錄執行 `python3 -m http.server 8765 --directory web`，開 http://localhost:8765/bobo/

## 送單方式
- `shop.json` 的 `lineId` 有填 → 「用 LINE 傳送訂單」（開啟 LINE 並帶入訂單文字）
- 沒填 → 整理好訂單文字＋撥打電話、複製訂單

## 上線（GitHub Pages）
- 公開 repo：https://github.com/czps99037/menu （**只放 `web/` 資料夾**，計畫與客戶資料留在私有專案，不上傳）
- 網址：https://czps99037.github.io/menu/bobo/
- 更新方式：在主專案 commit 後執行 `git subtree push --prefix web menu main`，約 1 分鐘後生效
