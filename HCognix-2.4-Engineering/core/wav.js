'use strict';
// Little-endian RIFF/WAVE. The browser and CLI share this PCM codec.
const Wave = (() => {
  const maxBytes = 192 * 1024 * 1024;
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  function checkRate(rate) {
    check(Number.isInteger(rate) && rate >= 8000 && rate <= 96000,
          'WAV 采样率须为 8000–96000 Hz');
  }
  function decode(input) {
    check(input instanceof ArrayBuffer || ArrayBuffer.isView(input), '请提供 WAV 二进制数据');
    check(input.byteLength >= 12 && input.byteLength <= maxBytes, 'WAV 文件过小或大于 192 MiB');
    const view = ArrayBuffer.isView(input)
      ? new DataView(input.buffer, input.byteOffset, input.byteLength)
      : new DataView(input);
    const u16 = p => view.getUint16(p, true);
    const u32 = p => view.getUint32(p, true);
    const tag = p => String.fromCharCode(view.getUint8(p), view.getUint8(p+1),
                                          view.getUint8(p+2), view.getUint8(p+3));
    check(tag(0) === 'RIFF' && tag(8) === 'WAVE', '需要小端 RIFF/WAVE 文件');
    const end = 8 + u32(4);
    check(end >= 12 && end <= view.byteLength, 'WAV RIFF 长度不符或文件被截断');
    let fmt, raw, chunks = 0;
    for (let p=12; p<end;) {
      check(++chunks <= 16384 && end-p >= 8, 'WAV 数据块异常');
      const id = tag(p), n = u32(p+4), at = p+8;
      check(at+n <= end, 'WAV 数据块超出文件边界');
      if (id === 'fmt ') {
        check(!fmt && n >= 16 && n !== 17, 'WAV 格式块重复或不完整');
        if (n >= 18) check(u16(at+16) <= n-18, 'WAV 格式扩展超出边界');
        fmt = {at,n};
      } else if (id === 'data') {
        check(!raw && n > 0, 'WAV 音频数据块重复或为空');
        raw = {at,n};
      }
      // Some encoders omit the optional final pad byte of odd-length PCM8.
      p = at+n;
      if (p < end) p += n & 1;
    }
    check(fmt && raw, 'WAV 缺少格式块或音频数据');
    const p = fmt.at, channels = u16(p+2), rate = u32(p+4), stride = u16(p+12), bits = u16(p+14);
    check(channels === 1 || channels === 2, 'WAV 仅支持单声道或双声道');
    checkRate(rate);
    let code = u16(p);
    if (code === 0xfffe) {
      check(fmt.n >= 40 && u16(p+16) >= 22, 'WAV 扩展格式不完整');
      code = u32(p+24);
      const guid = [0,0,16,0,128,0,0,170,0,56,155,113];
      check(guid.every((v,i) => view.getUint8(p+28+i) === v), 'WAV 子格式不受支持');
      const valid = u16(p+18);
      check(valid > 0 && valid <= bits && (code !== 3 || valid === bits), 'WAV 有效位深不正确');
    }
    check((code === 1 && [8,16,24,32].includes(bits)) ||
          (code === 3 && [32,64].includes(bits)), 'WAV 须为 PCM 8/16/24/32 位或浮点 32/64 位');
    const bytes = bits/8;
    check(stride === channels*bytes && u32(p+8) === rate*stride && raw.n % stride === 0,
          'WAV 帧长、字节率或采样数据不一致');
    const count = raw.n/stride;
    check(count <= rate*120, 'WAV 超过 120 秒，请先截取短片段');
    let read;
    if (code === 3) {
      read = pos => {
        const f = bits === 32 ? view.getFloat32(pos,true) : view.getFloat64(pos,true);
        check(Number.isFinite(f), 'WAV 包含无效浮点样本');
        return Math.min(1,Math.max(-1,f));
      };
    } else if (bits === 8) read = pos => (view.getUint8(pos)-128)/128;
    else if (bits === 16) read = pos => view.getInt16(pos,true)/32768;
    else if (bits === 24) read = pos => (u16(pos)+65536*view.getInt8(pos+2))/8388608;
    else read = pos => view.getInt32(pos,true)/2147483648;
    const data = new Float32Array(count);
    if (channels === 1) {
      for (let i=0,j=raw.at; i<count; i++,j+=stride) data[i] = read(j);
    } else {
      let el=0, er=0, em=0;
      for (let i=0,j=raw.at; i<count; i++,j+=stride) {
        const l=read(j), r=read(j+bytes), m=(l+r)*0.5;
        data[i]=m;
        el+=l*l; er+=r*r; em+=m*m;
      }
      // Retain the higher-energy channel if the mono mean loses >12 dB.
      if (em*32 < el+er) {
        const first=raw.at+(er>el ? bytes : 0);
        for (let i=0,j=first; i<count; i++,j+=stride) data[i]=read(j);
      }
    }
    return {data,rate};
  }
  function encode(data,rate=16000) {
    checkRate(rate);
    check(data && Number.isInteger(data.length) && data.length > 0 && data.length <= 120*rate,
          'WAV 导出需要非空且不超过 120 秒的音频');
    const n=data.length*2, output=new ArrayBuffer(44+n), view=new DataView(output);
    const put=(p,t)=>{for(let k=0;k<t.length;k++)view.setUint8(p+k,t.charCodeAt(k))};
    put(0,'RIFF'); view.setUint32(4,n+36,true); put(8,'WAVE'); put(12,'fmt ');
    view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
    view.setUint32(24,rate,true); view.setUint32(28,rate*2,true);
    view.setUint16(32,2,true); view.setUint16(34,16,true);
    put(36,'data'); view.setUint32(40,n,true);
    for (let i=0; i<data.length; i++) {
      check(Number.isFinite(data[i]), '不能导出无效音频样本');
      view.setInt16(44+2*i,Math.max(-32768,Math.min(32767,Math.round(data[i]*32768))),true);
    }
    return output;
  }
  return {decode,encode};
})();
if (typeof module !== 'undefined' && module.exports) module.exports=Wave;
