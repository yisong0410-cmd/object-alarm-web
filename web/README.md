# 網站版物品掃描鬧鐘

此資料夾是純靜態網站；攝影機影像與 YOLO辨識都在瀏覽器內執行，不需要後端。

## 本機測試

```powershell
python -m http.server 8000 --directory web
```

然後在瀏覽器開啟 `http://localhost:8000`。瀏覽器攝影機在 localhost 可使用；正式網站必須使用 HTTPS。

## 免費上線

1. 建立 GitHub 帳號，將專案上傳到 GitHub。
2. 在 Netlify 建立帳號並用 GitHub 匯入專案。
3. 建置目錄設定為 `web`，發佈目錄也設定為 `web`。
4. Netlify 會提供免費 `*.netlify.app` 網址。

若使用 Netlify，專案根目錄的 `netlify.toml` 可直接提供發佈設定。

## 模型

網站使用 `web/models/yolo11n.onnx`。模型是從本專案的 `yolo11n.pt` 匯出，COCO 類別輸出為 80 類。
