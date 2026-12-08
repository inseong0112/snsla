// Teeth in Data.pdf order. Images are images/<id>_<view>.jpg (see tools/crop.py).
const TEETH = [
  ["u1", "상악 중절치", "Maxillary central incisor", "incisor"],
  ["u2", "상악 측절치", "Maxillary lateral incisor", "incisor"],
  ["u3", "상악 견치", "Maxillary canine", "canine"],
  ["u4", "상악 제1소구치", "Maxillary first premolar", "premolar"],
  ["u5", "상악 제2소구치", "Maxillary second premolar", "premolar"],
  ["u6", "상악 제1대구치", "Maxillary first molar", "molar"],
  ["u7", "상악 제2대구치", "Maxillary second molar", "molar"],
  ["u8", "상악 제3대구치", "Maxillary third molar", "molar"],
  ["l1", "하악 중절치", "Mandibular central incisor", "incisor"],
  ["l2", "하악 측절치", "Mandibular lateral incisor", "incisor"],
  ["l3", "하악 견치", "Mandibular canine", "canine"],
  ["l4", "하악 제1소구치", "Mandibular first premolar", "premolar"],
  ["l5", "하악 제2소구치", "Mandibular second premolar", "premolar"],
  ["l6", "하악 제1대구치", "Mandibular first molar", "molar"],
  ["l7", "하악 제2대구치", "Mandibular second molar", "molar"],
  ["l8", "하악 제3대구치", "Mandibular third molar", "molar"],
].map(([id, ko, en, group]) => ({ id, ko, en, group }));

// View codes: f = facial, l = lingual, m = mesial, d = distal, o = incisal/occlusal.
const isAnterior = (tooth) => tooth.group === "incisor" || tooth.group === "canine";

const viewsOf = (tooth) => [
  isAnterior(tooth) ? { id: "f", ko: "순면", en: "Labial" } : { id: "f", ko: "협면", en: "Buccal" },
  { id: "l", ko: "설면", en: "Lingual" },
  { id: "m", ko: "근심면", en: "Mesial" },
  { id: "d", ko: "원심면", en: "Distal" },
  isAnterior(tooth) ? { id: "o", ko: "절단면", en: "Incisal" } : { id: "o", ko: "교합면", en: "Occlusal" },
];

if (typeof module !== "undefined") module.exports = { TEETH, isAnterior, viewsOf };
