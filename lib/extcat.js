'use strict';
const cats = {
  video: 'mp4 mkv mov avi wmv flv webm m4v mpg mpeg ts m2ts 3gp',
  image: 'jpg jpeg png gif bmp tif tiff webp heic heif raw cr2 nef arw dng psd svg ico',
  audio: 'mp3 wav flac aac ogg m4a wma opus aiff mid',
  doc: 'pdf doc docx xls xlsx ppt pptx odt ods odp txt rtf md csv epub',
  archive: 'zip rar 7z tar gz bz2 xz zst cab tgz',
  disk: 'iso img vhd vhdx vmdk qcow2 vdi wim esd',
  app: 'exe msi msix appx dll sys msp',
  code: 'js ts jsx tsx py java c cpp h cs go rs rb php html css json xml yml yaml lua sql',
  model: 'gguf safetensors ckpt pt pth bin onnx h5 pb tflite',
  cache: 'tmp temp cache log dmp etl',
};
const extCat = {};
for (const [c, list] of Object.entries(cats)) for (const e of list.split(' ')) extCat[e] = c;

const catOf = (ext) => extCat[ext] || 'other';

function group(rawExt) {
  const out = {};
  for (const [e, v] of Object.entries(rawExt)) {
    const c = catOf(e);
    const s = out[c] || (out[c] = { size: 0, count: 0, exts: {} });
    s.size += v.size; s.count += v.count;
    if (e) s.exts[e] = (s.exts[e] || 0) + v.size;
  }
  return out;
}

module.exports = { extCat, catOf, group };
