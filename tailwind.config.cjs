// Konfigurasi Tailwind untuk membangun tailwind.css (dijalankan oleh .github/workflows/pages.yml).
// Isi theme.extend harus sama dengan konfigurasi cadangan (fallback CDN) di index.html.
module.exports = {
  content: ['./index.html', './app.js', './dominoLogic.js'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'sans-serif'],
      },
      colors: {
        domino: {
          yellow: '#FACC15',       // Kuning khas kartu domino ACBC
          yellowDark: '#EAB308',   // Kuning keemasan
          yellowLight: '#FEF9C3',  // Kuning mentega lembut
          yellowBg: '#FFFBEB',     // Krem kuning sangat lembut
          red: '#DC2626',          // Merah titik balak & garis pembagi domino
          redHover: '#B91C1C',     // Merah tua hover
          redLight: '#FEE2E2',     // Merah pastel muda
          blue: '#0284C7',         // Biru huruf "A" & "B" pada box ACBC
          blueLight: '#E0F2FE',    // Biru pastel muda
          black: '#1C1917',        // Hitam arang kartu
          darkCard: '#18181B',     // Hitam pekat kartu ringkasan
          border: '#EFE8CD',       // Garis batas bernuansa hangat
          bg: '#F6F3E7'            // Latar belakang meja / kanvas hangat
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
