/**
 * cert.js - High-Res 1200x850 PNG Certificate Exporter for BIO-HUNTER
 */
(function () {
  const BioCert = {
    generateCanvas(save) {
      const W = 1200;
      const H = 850;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');

      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#0f172a');
      bg.addColorStop(0.5, '#172554');
      bg.addColorStop(1, '#0f172a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 10;
      ctx.strokeRect(24, 24, W - 48, H - 48);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 3;
      ctx.strokeRect(42, 42, W - 84, H - 84);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 24px Outfit, Prompt, sans-serif';
      ctx.fillText('BIO-HUNTER • นักล่าเชื้อจิ๋ว', W / 2, 118);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 52px Prompt, sans-serif';
      ctx.fillText('เกียรติบัตรผู้พิทักษ์สุขภาพ', W / 2, 186);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '22px Prompt, sans-serif';
      ctx.fillText('ขอมอบให้ไว้เพื่อแสดงว่า', W / 2, 250);

      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 46px Prompt, sans-serif';
      ctx.fillText(save.studentName || 'ฮันเตอร์น้อย', W / 2, 316);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '26px Prompt, sans-serif';
      ctx.fillText(save.schoolName || 'โรงเรียนสุขภาพดี', W / 2, 372);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '22px Prompt, sans-serif';
      ctx.fillText('ผ่านการฝึกทักษะป้องกัน 3 โรคติดต่อสำคัญในวัยเรียนผ่านภารกิจ BIO-HUNTER', W / 2, 434);
      ctx.fillText('ไข้เลือดออก • อุจจาระร่วง • ไข้หวัดใหญ่', W / 2, 468);

      const bd = window.BioData || {};
      const totalStages = Array.isArray(bd.STAGES) ? bd.STAGES.length : 12;
      const totalEvos = bd.EVOS ? Object.keys(bd.EVOS).length : 3;
      const totalDex = Array.isArray(bd.BIODEX) ? bd.BIODEX.length : 13;
      const totalPets = Array.isArray(bd.PETS) ? bd.PETS.length : 6;
      const dexCount = Object.keys(save.biodex || {}).length;
      const stats = [
        { label: 'ผ่านด่าน', val: `${save.highestCleared || 0}/${totalStages}`, c: '#34d399' },
        { label: 'อาวุธ Evo', val: `${(save.unlockedEvos || []).length}/${totalEvos}`, c: '#f97316' },
        { label: 'Bio-Dex', val: `${dexCount}/${totalDex}`, c: '#38bdf8' },
        { label: 'Endless สูงสุด', val: `${save.endlessBestSec || 0} วิ`, c: '#fde047' }
      ];
      let sx = 120;
      stats.forEach((st) => {
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 2;
        if (ctx.roundRect) {
          ctx.beginPath(); ctx.roundRect(sx, 530, 218, 118, 16); ctx.fill(); ctx.stroke();
        } else {
          ctx.fillRect(sx, 530, 218, 118); ctx.strokeRect(sx, 530, 218, 118);
        }
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 18px Prompt, sans-serif';
        ctx.fillText(st.label, sx + 109, 566);
        ctx.fillStyle = st.c;
        ctx.font = 'bold 34px Outfit, Prompt, sans-serif';
        ctx.fillText(st.val, sx + 109, 610);
        sx += 248;
      });

      const dateStr = new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' });
      ctx.fillStyle = '#94a3b8';
      ctx.font = '18px Prompt, sans-serif';
      ctx.fillText(`ออกให้ ณ วันที่ ${dateStr} • สะสมคู่หู ${save.ownedPets.length}/${totalPets} ตัว`, W / 2, 718);
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 20px Prompt, sans-serif';
      ctx.fillText('BIO-HUNTER ACADEMY', W / 2, 766);

      return canvas;
    },

    download(save, onPreview) {
      const url = this.generateCanvas(save).toDataURL('image/png');
      try {
        const a = document.createElement('a');
        a.href = url;
        a.download = 'BIO-HUNTER-Certificate.png';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => a.remove(), 400);
      } catch {}
      if (onPreview) onPreview(url);
    },

    async share(save, onPreview) {
      const canvas = this.generateCanvas(save);
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
      if (blob && navigator.share && navigator.canShare) {
        const file = new File([blob], 'BIO-HUNTER-Certificate.png', { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ title: 'เกียรติบัตร BIO-HUNTER', files: [file] });
            return 'shared';
          } catch (e) {
            if (e && e.name === 'AbortError') return 'cancelled';
          }
        }
      }
      this.download(save, onPreview);
      return 'downloaded';
    }
  };

  window.BioCert = BioCert;
})();
