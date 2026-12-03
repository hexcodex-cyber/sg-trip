# Singapore trip flight status

A public, no-login status page for a family trip between Auckland and Singapore. It is built to be read on a phone, a laptop, or a living-room television: plain HTML and CSS, ES5 JavaScript, no frameworks, and large high-contrast type.

**Live page:** https://hexcodex-cyber.github.io/sg-trip/

**Short typable address:** `hexcodex-cyber.github.io/sg-trip`

## What it shows

- Live clocks for Auckland (NZDT, UTC+13) and Singapore (SGT, UTC+8)
- Outbound flight NZ 280 (ticketed SQ 4280, Air New Zealand Boeing 787-9): an in-the-air progress bar and time to landing, then **Landed in Singapore** after the estimated arrival
- A route map of Auckland to Singapore with the plane’s position. The position is computed along the great-circle track from takeoff (04:30 UTC) to the estimated arrival (14:51 UTC) on 3 December 2026, and is clearly labelled **Estimated position**. After landing the plane is shown in Singapore; for the return, the track is reversed. The page will use a live ADS-B fix instead if a public, no-key source answers from the browser (most do not allow this because of CORS)
- How many days the family is in Singapore (3–22 December 2026, 20 calendar days)
- A countdown to the return flight SQ 285, then homeward progress, then **Back in Auckland**
- The typable URL and a QR code, so the page is easy to open on a TV remote or a phone
- Clocks that tick every second, and a full page refresh every three minutes

Status is computed in the browser from those known times, not from live radar. Links at the bottom open FlightAware for live tracking. No booking references or personal names are published. Coastlines on the map are from Natural Earth (public domain). The map is a self-contained SVG, so a television browser does not need to load map tiles.

## Testing

`node test-status.js` runs simulated-time checks (before departure, at the gate, mid-flight, landing, each stay day, the return flight, and great-circle map positions). A hidden `?at=2026-12-03T09:00:00Z` query string can also freeze the page at a UTC instant.

3 Dec 2026
