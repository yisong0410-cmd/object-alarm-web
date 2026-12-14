export const COCO_LABELS = [
  "人", "腳踏車", "汽車", "機車", "飛機", "公車", "火車", "卡車", "船",
  "交通號誌", "消防栓", "停車標誌", "停車計時器", "長椅", "鳥", "貓",
  "狗", "馬", "羊", "牛", "大象", "熊", "斑馬", "長頸鹿", "背包",
  "雨傘", "手提包", "領帶", "行李箱", "飛盤", "滑雪板", "滑雪板（單板）",
  "球", "風箏", "棒球棒", "棒球手套", "滑板", "衝浪板", "網球拍",
  "瓶子", "酒杯", "杯子", "叉子", "刀子", "湯匙", "碗", "香蕉", "蘋果",
  "三明治", "橘子", "花椰菜", "紅蘿蔔", "熱狗", "披薩", "甜甜圈", "蛋糕",
  "椅子", "沙發", "盆栽", "床", "餐桌", "馬桶", "電視", "筆記型電腦",
  "滑鼠", "遙控器", "鍵盤", "手機", "微波爐", "烤箱", "烤麵包機",
  "水槽", "冰箱", "書", "時鐘", "花瓶", "剪刀", "泰迪熊", "吹風機", "牙刷",
];

export function intersectionOverUnion(a, b) {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const right = Math.min(a.right, b.right);
  const bottom = Math.min(a.bottom, b.bottom);
  const width = Math.max(0, right - left);
  const height = Math.max(0, bottom - top);
  const intersection = width * height;
  const union = (a.right - a.left) * (a.bottom - a.top)
    + (b.right - b.left) * (b.bottom - b.top) - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function filterDetections(detections, selectedClassId, threshold = 0.45) {
  const candidates = detections
    .filter((item) => item.classId === selectedClassId && item.score >= threshold)
    .sort((a, b) => b.score - a.score);
  const kept = [];

  for (const candidate of candidates) {
    if (kept.every((item) => intersectionOverUnion(candidate, item) < 0.45)) {
      kept.push(candidate);
    }
  }
  return kept;
}

export class YoloDetector {
  constructor(modelUrl = "./models/yolo11n.onnx") {
    this.modelUrl = modelUrl;
    this.session = null;
  }

  async load() {
    if (this.session) {
      return;
    }
    if (!globalThis.ort) {
      throw new Error("ONNX Runtime 尚未載入，請確認網路連線。");
    }
    globalThis.ort.env.wasm.wasmPaths =
      "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";
    this.session = await globalThis.ort.InferenceSession.create(this.modelUrl, {
      executionProviders: ["wasm"],
    });
  }

  async detect(video, selectedClassId) {
    await this.load();
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 640;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(video, 0, 0, 640, 640);
    const pixels = context.getImageData(0, 0, 640, 640).data;
    const input = new Float32Array(3 * 640 * 640);

    for (let pixel = 0; pixel < 640 * 640; pixel += 1) {
      const source = pixel * 4;
      input[pixel] = pixels[source] / 255;
      input[640 * 640 + pixel] = pixels[source + 1] / 255;
      input[2 * 640 * 640 + pixel] = pixels[source + 2] / 255;
    }

    const inputTensor = new globalThis.ort.Tensor("float32", input, [1, 3, 640, 640]);
    const output = await this.session.run({
      [this.session.inputNames[0]]: inputTensor,
    });
    const tensor = output[this.session.outputNames[0]];
    return this.parseOutput(tensor.data, selectedClassId);
  }

  parseOutput(data, selectedClassId) {
    const anchors = 8400;
    const detections = [];

    for (let anchor = 0; anchor < anchors; anchor += 1) {
      const centerX = data[anchor];
      const centerY = data[anchors + anchor];
      const width = data[2 * anchors + anchor];
      const height = data[3 * anchors + anchor];
      let bestClass = 0;
      let bestScore = 0;

      for (let classId = 0; classId < 80; classId += 1) {
        const score = data[(4 + classId) * anchors + anchor];
        if (score > bestScore) {
          bestScore = score;
          bestClass = classId;
        }
      }

      if (bestClass === selectedClassId && bestScore >= 0.45) {
        detections.push({
          classId: bestClass,
          score: bestScore,
          left: centerX - width / 2,
          top: centerY - height / 2,
          right: centerX + width / 2,
          bottom: centerY + height / 2,
        });
      }
    }
    return filterDetections(detections, selectedClassId);
  }
}
