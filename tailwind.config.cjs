// Konfigurasi Tailwind untuk membangun tailwind.css (dijalankan oleh .github/workflows/pages.yml).
// Isi theme.extend harus sama dengan konfigurasi cadangan (fallback CDN) di index.html.
const sh = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const fam = n => Object.fromEntries(sh.map(s => [s, `rgb(var(--${n}-${s}) / <alpha-value>)`]));
const dom = n => `rgb(var(--domino-${n}) / <alpha-value>)`;
module.exports = {
  content: ['./index.html', './app.js', './dominoLogic.js'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'sans-serif'],
      },
      colors: {
        // Warna memakai variabel CSS (lihat bagian "Tema terang dan gelap" di index.html) agar mode malam otomatis
        amber: fam('amber'), slate: fam('slate'), stone: fam('stone'), rose: fam('rose'), sky: fam('sky'),
        emerald: fam('emerald'), yellow: fam('yellow'), violet: fam('violet'), red: fam('red'),
        domino: {
          yellow: dom('yellow'),       // Kuning khas kartu domino ACBC
          yellowDark: dom('yellowDark'),   // Kuning keemasan
          yellowLight: dom('yellowLight'),  // Kuning mentega lembut
          yellowBg: dom('yellowBg'),     // Krem kuning sangat lembut
          red: dom('red'),          // Merah titik balak & garis pembagi domino
          redHover: dom('redHover'),     // Merah tua hover
          redLight: dom('redLight'),     // Merah pastel muda
          blue: dom('blue'),         // Biru huruf "A" & "B" pada box ACBC
          blueLight: dom('blueLight'),    // Biru pastel muda
          black: dom('black'),        // Hitam arang kartu (teks utama)
          darkCard: dom('darkCard'),     // Hitam pekat kartu ringkasan
          border: dom('border'),       // Garis batas bernuansa hangat
          bg: dom('bg')            // Latar belakang meja / kanvas hangat
        }
      },
      boxShadow: {
        card: '0 4px 20px -2px rgba(180, 160, 100, 0.08), 0 2px 6px -1px rgba(180, 160, 100, 0.04)',
        pill: '0 4px 14px rgba(220, 38, 38, 0.25)',
        darkPill: '0 4px 14px rgba(28, 25, 23, 0.25)'
      }
    }
  }

};
