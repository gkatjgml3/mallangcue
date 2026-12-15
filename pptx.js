"use strict";

const pptxLimit = 30 * 1024 * 1024;
const slideLimit = 150;
const xmlLimit = 10 * 1024 * 1024;
const slidePath = /^ppt\/slides\/slide\d+\.xml$/u;

function readSlideXml(archive, path) {
  const bytes = archive[path];
  if (!bytes) return null;
  const xml = new DOMParser().parseFromString(fflate.strFromU8(bytes), "application/xml");
  if (xml.querySelector("parsererror")) throw new Error("슬라이드 내용을 읽을 수 없어요.");
  return xml;
}

function slideOrder(archive) {
  const presentation = readSlideXml(archive, "ppt/presentation.xml");
  const relationships = readSlideXml(archive, "ppt/_rels/presentation.xml.rels");
  if (!presentation || !relationships) throw new Error("PowerPoint에서 저장한 PPTX 파일인지 확인해 주세요.");
  const ids = Array.from(presentation.getElementsByTagNameNS("*", "sldId"), (node) =>
    Array.from(node.attributes).find((attribute) =>
      attribute.localName === "id" && attribute.namespaceURI?.endsWith("/relationships"),
    )?.value);
  if (ids.length > slideLimit) throw new Error(`슬라이드 ${slideLimit}장 이하인 PPTX를 불러올 수 있어요.`);
  const files = new Map();
  for (const relation of relationships.getElementsByTagNameNS("*", "Relationship")) {
    if (!relation.getAttribute("Type")?.endsWith("/slide") || relation.getAttribute("TargetMode") === "External") continue;
    const target = new URL(relation.getAttribute("Target"), "https://pptx.invalid/ppt/presentation.xml");
    const path = target.pathname.slice(1);
    if (target.origin === "https://pptx.invalid" && slidePath.test(path)) {
      files.set(relation.getAttribute("Id"), path);
    }
  }
  return ids.map((id) => files.get(id));
}

function slideContent(xml, index) {
  if (!xml) throw new Error("일부 슬라이드 파일이 빠져 있어 PPT를 열 수 없어요.");
  const lines = Array.from(xml.getElementsByTagNameNS("*", "p"), (paragraph) => {
    const text = Array.from(paragraph.getElementsByTagNameNS("*", "t"), (run) => run.textContent).join("").trim();
    const shape = paragraph.parentElement?.parentElement;
    const type = shape?.localName === "sp"
      ? shape.getElementsByTagNameNS("*", "ph")[0]?.getAttribute("type")
      : null;
    return { text, title: type === "title" || type === "ctrTitle" };
  }).filter(({ text }) => text);
  const titleLine = lines.find(({ title }) => title) ?? lines[0];
  return {
    title: titleLine?.text.slice(0, 120) ?? `슬라이드 ${index + 1}`,
    text: lines.filter((line) => line !== titleLine || line.text.length > 120).map(({ text }) => text).join("\n").slice(0, 5000),
  };
}

async function readPresentation(file) {
  if (!/\.pptx$/iu.test(file.name)) throw new Error(".pptx 형식의 파일을 선택해 주세요.");
  if (file.size > pptxLimit) throw new Error("30MB 이하인 PPTX를 불러올 수 있어요.");
  let total = 0;
  let archive;
  try {
    archive = fflate.unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter(entry) {
        const relevant = slidePath.test(entry.name) ||
          entry.name === "ppt/presentation.xml" || entry.name === "ppt/_rels/presentation.xml.rels";
        if (!relevant) return false;
        total += entry.originalSize;
        if (total > xmlLimit) throw new Error("슬라이드 데이터가 너무 커요.");
        return true;
      },
    });
  } catch {
    throw new Error("PPTX를 열 수 없어요. 손상 여부와 파일 크기를 확인해 주세요.");
  }
  const order = slideOrder(archive);
  if (!order.length) throw new Error("PPT에 슬라이드가 없어요.");
  return order.map((path, index) => slideContent(readSlideXml(archive, path), index));
}
