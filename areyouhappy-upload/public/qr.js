// Byte-mode QR Code Model 2, version 5-L, mask 0. The layout fits event URLs up to 106 bytes.
export function qrSvg(value) {
  const input = new TextEncoder().encode(value);
  if (input.length > 106) return '';
  const bits = [];
  const append = (number, width) => {
    for (let i = width - 1; i >= 0; i--) bits.push((number >>> i) & 1);
  };
  append(4,4);
  append(input.length,8);
  for (const byte of input) append(byte,8);
  append(0,4);
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i,i + 8).join(''),2));
  for (let i = 0; data.length < 108; i++) data.push(i % 2 ? 17 : 236);

  function multiply(a,b) {
    let product = 0;
    for (let i = 7; i >= 0; i--) {
      product = (product << 1) ^ ((product >>> 7) * 0x11d);
      product ^= ((b >>> i) & 1) * a;
    }
    return product;
  }
  let generator = [1];
  let root = 1;
  for (let i = 0; i < 26; i++) {
    const next = Array(generator.length + 1).fill(0);
    generator.forEach((coefficient,j) => {
      next[j] ^= coefficient;
      next[j + 1] ^= multiply(coefficient,root);
    });
    generator = next;
    root = multiply(root,2);
  }
  const remainder = data.concat(Array(26).fill(0));
  for (let i = 0; i < data.length; i++) {
    const factor = remainder[i];
    generator.forEach((coefficient,j) => { remainder[i + j] ^= multiply(coefficient,factor); });
  }
  const codewords = data.concat(remainder.slice(108));
  const size = 37;
  const matrix = Array.from({length:size},() => Array(size).fill(null));
  function set(x,y,on) {
    if (x >= 0 && x < size && y >= 0 && y < size) matrix[y][x] = Boolean(on);
  }
  for (const [cx,cy] of [[3,3],[33,3],[3,33]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const distance = Math.max(Math.abs(dx),Math.abs(dy));
      set(cx + dx,cy + dy,distance !== 2 && distance !== 4);
    }
  }
  for (let i = 8; i < size - 8; i++) {
    set(i,6,i % 2 === 0);
    set(6,i,i % 2 === 0);
  }
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    set(30 + dx,30 + dy,Math.max(Math.abs(dx),Math.abs(dy)) !== 1);
  }
  const format = i => (0x77c4 >>> i) & 1;
  for (let i = 0; i <= 5; i++) set(8,i,format(i));
  set(8,7,format(6)); set(8,8,format(7)); set(7,8,format(8));
  for (let i = 9; i < 15; i++) set(14 - i,8,format(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i,8,format(i));
  for (let i = 8; i < 15; i++) set(8,size - 15 + i,format(i));
  set(8,size - 8,true);

  let index = 0;
  let upward = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--;
    for (let step = 0; step < size; step++) {
      const y = upward ? size - 1 - step : step;
      for (const x of [right,right - 1]) if (matrix[y][x] === null) {
        const bit = index < codewords.length * 8 ? (codewords[index >>> 3] >>> (7 - index % 8)) & 1 : 0;
        set(x,y,bit ^ ((x + y) % 2 === 0));
        index++;
      }
    }
    upward = !upward;
  }
  const path = matrix.flatMap((row,y) => row.flatMap((black,x) => black ? ['M' + (x + 4) + ',' + (y + 4) + 'h1v1h-1z'] : [])).join('');
  return '<svg viewBox="0 0 45 45" role="img" aria-label="Kode QR untuk peserta" shape-rendering="crispEdges"><path fill="white" d="M0 0h45v45H0z"/><path fill="#102d29" d="' + path + '"/></svg>';
}
