'use strict';

// This is a browser-only prototype. No credentials, messages or payments leave this browser.
const KEY = 'ueberholspur-demo-v1';
const HALLS = ['Festsaal', 'Spiegelsaal', 'Gartensaal'];
const PRICES = { standing: 35, seated: 45 };
const STANDING_CAPACITY = 600;
const SEATED_CAPACITY = HALLS.length * 32;
const app = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = value => new Intl.NumberFormat('de-AT', {style:'currency',currency:'EUR'}).format(value);
const countTickets = orders => orders.reduce((sum, o) => sum + o.qty, 0);
const sumAmount = orders => orders.reduce((sum, o) => sum + o.amount, 0);
const seatLabel = seat => `${HALLS[seat.hall]} · Tisch ${seat.table} · Platz ${seat.seat}`;
const icons = {
 user:'<circle cx="12" cy="8" r="3.5"/><path d="M5 21v-3a7 7 0 0 1 14 0v3"/>',
 ticket:'<path d="M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4zM16 5v3m0 3v2m0 3v3"/>',
 pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z"/><circle cx="12" cy="10" r="2.5"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 11h18"/>',
 seat:'<path d="M6 12V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v7M4 11v6h16v-6M6 17v4m12-4v4M4 14h16"/>',
 spark:'<path d="m12 3 2.7 6.3L21 12l-6.3 2.7L12 21l-2.7-6.3L3 12l6.3-2.7z"/>',
 shield:'<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6zM8 12l3 3 5-6"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.1"/>',
 mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',
 check:'<path d="m5 12 4 4L19 6"/>',
 close:'<path d="m6 6 12 12M6 18 18 6"/>',
 menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
 chart:'<path d="M4 3v18h17M9 16v-5m5 5V7m5 9V4"/>',
 wallet:'<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 8h18m-5 4h5v5h-5zM6 5V3h12v2"/>',
 download:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/>',
 home:'<path d="m3 11 9-8 9 8M5 9v12h5v-7h4v7h5V9"/>',
 logout:'<path d="M10 4H4v16h6m4-12 4 4-4 4m-5-4h12"/>',
 camera:'<path d="M3 7h4l2-3h6l2 3h4v14H3z"/><circle cx="12" cy="13" r="4"/>',
 flag:'<path d="M5 21V3m0 1h14l-3 5 3 5H5M9 4v10m5-10v10M5 9h12"/>'
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.info}</svg>`;
const flag = () => `<span class="flag" aria-hidden="true">${'<i></i>'.repeat(16)}</span>`;
const brand = () => `<a class="brand" href="#home" aria-label="HTL Leonding Maturaball Startseite">${flag()}<span><strong>HTL LEONDING</strong><small>DER MATURABALL</small></span></a>`;

function seedOrders() {
 const names = ['Alex M.','Lena S.','Noah W.','Mia H.','Paul F.','Emma K.','Luca B.','Anna R.','Elias T.','Sophie L.','Ben D.','Marie G.','Theo P.','Laura N.','Felix A.','Hannah C.','Leo V.','Clara Z.'];
 return names.map((name,i) => {
  const type = i % 3 === 0 ? 'seated' : 'standing';
  const qty = type === 'seated' ? 2 : (i % 4) + 1;
  const seats = type === 'seated' ? [1,2].map(seat => ({hall:Math.floor(i/6),table:1+(i%6)/3,seat})) : [];
  return {id:`DEMO-${String(i+1).padStart(3,'0')}`,name,email:`beispiel${i+1}@example.invalid`,type,qty,seats,amount:PRICES[type]*qty,mode:i%2?'guest':'student',status:i<11?'paid':i<16?'payment':'email',created:`2026-11-${20+Math.floor(i/3)}T${String(10+i%9).padStart(2,'0')}:00:00+01:00`,seed:true};
 });
}
let state;
try { state = JSON.parse(localStorage.getItem(KEY)); } catch {}
if (!state || !Array.isArray(state.orders) || !Array.isArray(state.mail)) state = {orders:seedOrders(),mail:[]};
let user;
try { user = JSON.parse(sessionStorage.getItem('ball-demo-user')); } catch {}
let draft = {type:'standing',qty:1,seats:[],hall:0,mode:user?'student':'guest',name:user?.name||'',email:user?.email||'',consent:false};
let bookingStep = 1;
let adminTab = 'overview';
let adminSearch = '';
let adminFilter = 'all';
let priorFocus;
let modalKind = '';
let loginPurpose = 'account';
let loginRequest = null;
function save() {
 try { localStorage.setItem(KEY,JSON.stringify(state)); }
 catch { toast('Der Browser kann die Demo-Daten nicht dauerhaft speichern.'); }
}
function setUser(value) {
 user=value;
 try { value ? sessionStorage.setItem('ball-demo-user',JSON.stringify(value)) : sessionStorage.removeItem('ball-demo-user'); } catch {}
}
function route() { return (location.hash.slice(1)||'home').split('/'); }
function toast(message) {
 const el=document.getElementById('toast');
 el.textContent=message;el.classList.add('visible');
 clearTimeout(toast.timeout);toast.timeout=setTimeout(()=>el.classList.remove('visible'),4200);
}
function header(active='home') {
 return `<header class="site-header"><div class="container header-inner">${brand()}
  <nav class="desktop-nav" aria-label="Hauptnavigation"><a href="#home" class="${active==='home'?'active':''}">Der Ball</a><a href="#tickets" class="${active==='tickets'?'active':''}">Tickets & Plätze</a><a href="#gallery" class="${active==='gallery'?'active':''}">Rückblick</a><a href="https://www.htl-leonding.at/" target="_blank" rel="noopener noreferrer">Unsere HTL</a></nav>
  <div class="header-actions"><button class="login-link" data-action="account" aria-label="${user?'Mein Konto':'Als Schüler anmelden'}">${icon('user')}<span>${user?'Mein Konto':'Anmelden'}</span></button><a class="button yellow" href="#tickets">${icon('ticket')} <span class="header-ticket-full">Tickets sichern</span><span class="header-ticket-short">Tickets</span></a><button class="menu-button" data-action="menu" aria-label="Menü öffnen" aria-controls="mobile-menu" aria-expanded="false">${icon('menu')}</button></div>
  <nav id="mobile-menu" class="mobile-menu" aria-label="Mobile Navigation" hidden><a href="#home">Der Ball</a><a href="#tickets">Tickets & Plätze</a><a href="#gallery">Rückblick</a><a href="#account">Meine Tickets</a><a href="https://www.htl-leonding.at/" target="_blank" rel="noopener noreferrer">Unsere HTL</a></nav>
 </div></header><div class="demo-ribbon">INTERAKTIVER PROTOTYP · Beispieldaten & simulierte E-Mails · <a href="#admin">Admin-Demo ansehen</a></div>`;
}
function footer() {
 return `<footer class="footer"><div class="container"><div class="footer-top">${brand()}<div class="footer-links"><a href="https://www.htl-leonding.at/" target="_blank" rel="noopener noreferrer">Schulhomepage</a><button data-action="inbox">Demo-Postfach</button><a href="#admin">Admin-Demo</a><button data-action="legal" data-tab="privacy">Datenschutz</button><button data-action="legal" data-tab="imprint">Impressum & Bildrechte</button></div></div><div class="footer-bottom"><span>Mit Vorfreude gestaltet. Für die Zielgerade unseres Jahrgangs.</span><span>© ${new Date().getFullYear()} · HTL Leonding Maturaball · Design-Prototyp</span></div></div></footer>`;
}
const memories = [
 {title:'Ein großer Auftritt.',sub:'Die Eröffnung',file:'ball-1.svg'},
 {title:'Die Nacht gehört uns.',sub:'Auf der Tanzfläche',file:'ball-2.svg'},
 {title:'Momente, die bleiben.',sub:'Ein Abend im Palais',file:'ball-3.svg'}
];
function memoryCard(m,i) { return `<button class="memory-card" data-action="memory" data-index="${i}" aria-label="${m.title} – Illustrationsvorschau öffnen"><img src="assets/${m.file}" alt="Eigene Illustration eines festlichen Ballabends – kein Foto des letzten Balls" loading="lazy"><span class="memory-placeholder">Illustrationsvorschau</span><span class="memory-caption"><strong>${m.title}</strong><small>${m.sub}</small></span></button>`; }
function homePage() {
 return `${header('home')}<main id="main"><section class="hero"><div class="container hero-inner"><p class="eyebrow">Der Maturaball der HTL Leonding</p><h1 class="hero-title"><span class="cars">CARS</span><span class="main-title">5 Jahre auf<span>der Überholspur.</span></span></h1><p class="hero-copy">Fünf Jahre Vollgas. Eine unvergessliche Nacht.<br>Feiern wir gemeinsam unsere Zielgerade.</p>${availabilityOverview()}<div class="hero-buttons"><a class="button yellow" href="#tickets">${icon('ticket')} Jetzt Tickets sichern</a><a class="button outline" href="#gallery">Den letzten Ball entdecken</a></div><div class="hero-stamp" aria-label="Fünf Jahre. Eine Nacht."><span>FÜNF JAHRE.</span><strong>EINE NACHT.</strong><span>UNSER FINALE.</span></div><div class="racing-line"></div><div class="hero-art"><img src="assets/grand-tourer.svg" alt="Markenfreier weißer Sportwagen, eigens für den Prototyp illustriert"></div><div class="hero-bottom"><span>${icon('pin')} Im Palais</span><span>${icon('calendar')} Termin folgt</span><span>${icon('spark')} Black Tie. Full Speed.</span></div><span class="hero-edition">LEONDING · THE GRADUATION EDITION</span></div></section><div class="checker" aria-hidden="true"></div>
 <div class="container intro-strip"><div class="intro-item">${icon('flag')}<div><strong>Eine Nacht. Unser Meilenstein.</strong><small>Von der ersten Klasse bis zur Ziellinie.</small></div></div><div class="intro-item">${icon('seat')}<div><strong>Dein Platz im Palais.</strong><small>Stehplatz oder dein Lieblingsplatz im Saal.</small></div></div><div class="intro-item">${icon('mail')}<div><strong>Einfach reserviert.</strong><small>E-Mail bestätigen, Zahlungsinfos erhalten.</small></div></div></div>
 <section class="section container"><div class="section-heading"><div><span class="eyebrow">Deine Eintrittskarte ins Finale</span><h2>Bereit für die <span class="serif">Zielgerade?</span></h2></div><p>Mittendrin auf der Tanzfläche oder mit festem Sitzplatz. Du entscheidest, wie du mit uns feierst.</p></div><div class="tickets-preview">${ticketPreview('standing')}${ticketPreview('seated')}</div><div class="note-line">${icon('info')} Beispielpreise im Prototyp. Termin, Preise und Saalaufteilung werden noch bestätigt.</div></section>
 <section class="memory-section"><div class="container section"><div class="section-heading"><div><span class="eyebrow">Ein Blick in den Rückspiegel</span><h2>Was für eine <span class="serif">Nacht.</span></h2></div><a class="text-link" href="#gallery">Zum Rückblick</a></div><div class="memory-grid">${memories.map(memoryCard).join('')}</div><p class="note-line">${icon('camera')} Hier folgen freigegebene Fotos des letzten Maturaballs. Aktuell: eigene Illustrationen als Platzhalter.</p></div></section>
 <section class="container closing"><div><span class="eyebrow">Gemeinsam bis zur Ziellinie</span><h2>Fünf Jahre, die <span class="serif">verbinden.</span></h2></div><div><p>Hinter diesem Abend steckt unser Jahrgang. Und hinter unserem Jahrgang eine Schule, die uns auf den Weg gebracht hat.</p><a class="text-link" href="https://www.htl-leonding.at/" target="_blank" rel="noopener noreferrer">Die HTL Leonding kennenlernen</a></div></section></main>${footer()}`;
}
function ticketPreview(type) {
 const seated=type==='seated';
 const available=remainingTickets(type);
 return `<article class="ticket-card"><div><span class="ticket-icon">${icon(seated?'seat':'ticket')}</span><h3>${seated?'Sitzplatz':'Stehplatz'}</h3><p>${seated?'Dein reservierter Sitzplatz im Palais. Wähle Saal, Tisch und Platz direkt im Saalplan.':'Die ganze Nacht in Bewegung. Zugang zum Ball und freie Fahrt auf die Tanzfläche.'}</p>${availabilityLabel(type)}<span class="badge">${seated?'Inklusive frei wählbarem Sitzplatz':'Für alle, die mittendrin sein wollen'}</span></div><div class="ticket-right"><div class="price">${money(PRICES[type])}<small>pro Person · Demopreis</small></div><button class="button ${seated?'':'light'}" data-action="start-ticket" data-type="${type}" ${available===0?'disabled':''}>${available===0?'Ausverkauft':'Ticket auswählen'}</button></div></article>`;
}
function steps() {
 return `<div class="steps" aria-label="Buchungsfortschritt">${['Ticket & Platz','Deine Daten','Überprüfen','Bestätigung'].map((s,i)=>`<div class="step ${bookingStep===i+1?'active':bookingStep>i+1?'complete':''}" ${bookingStep===i+1?'aria-current="step"':''}><span>${bookingStep>i+1?'✓':i+1}</span>${s}</div>`).join('')}</div>`;
}
function total() { return PRICES[draft.type]*(draft.type==='seated'?draft.seats.length:draft.qty); }
function quantity() { return draft.type==='seated'?draft.seats.length:draft.qty; }
function remainingTickets(type,hall=null) {
 const capacity=type==='standing'?STANDING_CAPACITY:hall===null?SEATED_CAPACITY:SEATED_CAPACITY/HALLS.length;
 // Pending e-mail confirmations already hold their tickets, just like the seat plan.
 const active=state.orders.filter(o=>o.type===type&&o.status!=='cancelled');
 const reserved=type==='standing'?countTickets(active):new Set(active.flatMap(o=>o.seats.filter(s=>hall===null||s.hall===hall).map(s=>`${s.hall}-${s.table}-${s.seat}`))).size;
 return Math.max(0,capacity-reserved);
}
function availabilityLabel(type) {
 const remaining=remainingTickets(type);
 const label=type==='standing'?(remaining===1?'Stehplatz':'Stehplätze'):(remaining===1?'Sitzplatz':'Sitzplätze');
 return `<span class="ticket-availability ${remaining===0?'sold-out':''}">${remaining===0?'Ausverkauft':`Noch <b>${remaining}</b> ${label} verfügbar`}</span>`;
}
function availabilityOverview() {
 const standing=remainingTickets('standing');
 const seated=remainingTickets('seated');
 const total=standing+seated;
 return `<div class="availability-overview" id="ticket-verfuegbarkeit" role="status"><div class="availability-overview-title">${icon('ticket')}<span>Noch <strong>${total}</strong> ${total===1?'Ticket':'Tickets'} verfügbar</span></div><div class="availability-overview-details"><span><b>${standing}</b> ${standing===1?'Stehplatz':'Stehplätze'}</span><span><b>${seated}</b> ${seated===1?'Sitzplatz':'Sitzplätze'}</span><small>Demo-Bestand</small></div></div>`;
}
function selectionAvailable() {
 return quantity()>0&&(draft.type==='standing'?draft.qty<=remainingTickets('standing'):draft.seats.every(s=>!occupiedSeat(s.hall,s.table,s.seat)));
}
function summary() {
 return `<aside class="summary" aria-label="Deine Buchungsübersicht"><span class="eyebrow">Dein Boxenstopp</span><h2>Dein Abend beginnt hier.</h2><div class="summary-row"><span>${quantity()} × ${draft.type==='seated'?'Sitzplatz':'Stehplatz'}</span><span>${money(PRICES[draft.type])} / Pers.</span></div>${draft.type==='seated'?draft.seats.map(s=>`<div class="summary-row"><span>${esc(seatLabel(s))}</span></div>`).join(''):''}<div class="summary-row"><span>Zusatzgebühren</span><span>${money(0)}</span></div><div class="summary-total"><span>Gesamt</span><strong>${money(total())}</strong></div>${bookingStep===1?`<button class="button yellow full" data-action="booking-next" ${!selectionAvailable()?'disabled':''}>Weiter zu deinen Daten</button>`:bookingStep===2?'<button class="button yellow full" type="submit" form="contact-form">Buchung überprüfen</button>':`<button class="button yellow full" data-action="place-order">Reservierung anfragen</button>`}<p>${icon('shield')} Demo: keine echte Bestellung oder Abbuchung.</p><p>E-Mail bestätigen. Danach erhältst du die Zahlungsinformationen.</p></aside>`;
}
function occupiedSeat(hall,table,seat) {
 return state.orders.some(o=>o.status!=='cancelled'&&o.seats.some(s=>s.hall===hall&&s.table===table&&s.seat===seat));
}
function seatsPanel() {
 return `<div class="hall-tabs" aria-label="Saal wählen">${HALLS.map((name,i)=>`<button class="pill ${draft.hall===i?'active':''}" data-action="hall" data-hall="${i}" aria-pressed="${draft.hall===i}">${name} <span class="hall-remaining">${remainingTickets('seated',i)} frei</span></button>`).join('')}</div><p class="hall-availability" role="status">${HALLS[draft.hall]}: <strong>${remainingTickets('seated',draft.hall)} von ${SEATED_CAPACITY/HALLS.length} Sitzplätzen</strong> noch verfügbar.</p><div class="hall-plan"><div class="stage">Tanzfläche / Bühne</div><div class="tables">${[1,2,3,4].map(table=>`<div class="table-wrap"><div class="seat-table"><span>Tisch ${table}</span>${[1,2,3,4,5,6,7,8].map(seat=>{
  const selected=draft.seats.some(s=>s.hall===draft.hall&&s.table===table&&s.seat===seat);
  const occupied=occupiedSeat(draft.hall,table,seat);
  return `<button class="seat-btn ${selected?'selected':''}" data-action="seat" data-table="${table}" data-seat="${seat}" ${occupied?'disabled':''} aria-pressed="${selected}" aria-label="${HALLS[draft.hall]}, Tisch ${table}, Platz ${seat}${occupied?', belegt':selected?', ausgewählt':''}">${seat}</button>`;
 }).join('')}</div></div>`).join('')}</div><div class="seat-legend"><span><i></i>Frei</span><span><i class="selected"></i>Deine Auswahl</span><span><i class="occupied"></i>Belegt</span></div></div><p class="note-line">${icon('info')} Beispielplan, kein offizieller Palais-Grundriss. Bis zu 6 Plätze, auch in verschiedenen Sälen.</p>`;
}
function bookingPage() {
 let content;
 if (bookingStep===1) content=`<section class="panel"><h2>Wie möchtest du mitfeiern?</h2><div class="choice-grid">${['standing','seated'].map(type=>`<button class="choice ${draft.type===type?'selected':''}" data-action="ticket-type" data-type="${type}" aria-pressed="${draft.type===type}" ${remainingTickets(type)===0?'disabled':''}>${icon(type==='seated'?'seat':'ticket')}<h3>${type==='seated'?'Sitzplatz':'Stehplatz'}</h3><p>${type==='seated'?'Mit eigenem Platz im Saal deiner Wahl.':'Freier Zugang zum Ball und zur Tanzfläche.'}</p><strong>${money(PRICES[type])}</strong>${availabilityLabel(type)}</button>`).join('')}</div><p class="availability-note">Verfügbarkeit laut Demo-Bestand. Offene Reservierungen sind bereits abgezogen; deine aktuelle Auswahl wird erst beim Anfragen reserviert.</p>${draft.type==='standing'?`<div class="quantity-row"><span>Wie viele Tickets brauchst du?</span><div class="quantity"><button data-action="qty" data-delta="-1" aria-label="Ein Ticket weniger" ${draft.qty===1?'disabled':''}>−</button><span aria-live="polite">${draft.qty}</span><button data-action="qty" data-delta="1" aria-label="Ein Ticket mehr" ${draft.qty>=Math.min(6,remainingTickets('standing'))?'disabled':''}>+</button></div></div>${draft.qty>remainingTickets('standing')?'<p class="error" role="status">Für diese Anzahl sind nicht mehr genügend Stehplätze verfügbar. Bitte passe deine Auswahl an.</p>':''}`:seatsPanel()}</section>`;
 else if (bookingStep===2) content=`<section class="panel"><h2>Schön, dass du dabei bist.</h2><div class="choice-grid"><button class="choice ${draft.mode==='guest'?'selected':''}" data-action="guest" aria-pressed="${draft.mode==='guest'}">${icon('user')}<h3>Als Gast</h3><p>Ohne Account fortfahren.</p></button><button class="choice ${draft.mode==='student'?'selected':''}" data-action="student" aria-pressed="${draft.mode==='student'}">${icon('shield')}<h3>Als Schüler:in</h3><p>Mit deiner Schul-E-Mail.</p></button></div>${draft.mode==='student'&&!user?'<div class="notice">Bitte öffne die Schüleranmeldung und bestätige den Demo-Anmeldelink.</div>':`<form id="contact-form"><div class="form-grid"><label class="field"><span>Vor- und Nachname</span><input name="name" autocomplete="name" value="${esc(draft.name)}" placeholder="Dein vollständiger Name" required maxlength="100"></label><label class="field"><span>${draft.mode==='student'?'Schul-E-Mail':'E-Mail-Adresse'}</span><input name="email" type="email" autocomplete="email" value="${esc(draft.email)}" placeholder="du@beispiel.at" required maxlength="180" ${draft.mode==='student'?'readonly':''}></label></div><label class="check-field"><input name="consent" type="checkbox" required ${draft.consent?'checked':''}><span>Ich habe die <button type="button" data-action="legal" data-tab="privacy">Datenschutzhinweise</button> gelesen. Meine Angaben werden in diesem Prototyp lokal im Browser gespeichert.</span></label><div class="notice">${icon('mail')} Du bestätigst zuerst deine E-Mail-Adresse. Erst danach bekommst du die Zahlungsinformationen. In der Demo findest du beide Nachrichten im Demo-Postfach.</div></form>`}</section><button class="back-link" data-action="booking-back">Zurück zur Ticketauswahl</button>`;
 else content=`<section class="panel"><h2>Alles auf Start?</h2><p class="small muted">Bitte überprüfe deine Angaben vor der Demo-Reservierung.</p><dl class="review-list"><dt>Name</dt><dd>${esc(draft.name)}</dd><dt>${draft.mode==='student'?'Schul-E-Mail':'E-Mail-Adresse'}</dt><dd>${esc(draft.email)}</dd><dt>Zugang</dt><dd>${draft.mode==='student'?'Schülerkonto':'Gastbuchung'}</dd><dt>Tickets</dt><dd>${quantity()} × ${draft.type==='seated'?'Sitzplatz':'Stehplatz'}</dd>${draft.seats.length&&draft.type==='seated'?`<dt>Deine Plätze</dt><dd>${draft.seats.map(s=>esc(seatLabel(s))).join('<br>')}</dd>`:''}</dl><div class="notice">Beispielpreise und Beispiel-Saalplan. Mit „Reservierung anfragen“ wird nur eine lokale Demo-Buchung angelegt. Bitte keine echten Zahlungen vornehmen.</div></section><button class="back-link" data-action="booking-back">Angaben bearbeiten</button>`;
 return `${header('tickets')}<main class="container" id="main"><div class="page-head"><span class="eyebrow">Dein Ticket zur Zielgeraden</span><h1>Wir sehen uns <span class="serif">im Palais.</span></h1><p>Such dir deinen Platz aus. Den Rest erledigen wir Schritt für Schritt.</p>${availabilityOverview()}</div>${steps()}<div class="booking-layout"><div class="booking-content">${content}</div>${summary()}</div></main>${footer()}`;
}
const statusText = {email:'E-Mail unbestätigt',payment:'Zahlung offen',paid:'Bezahlt',cancelled:'Storniert'};
function badge(status) { return `<span class="badge ${status}">${statusText[status]||esc(status)}</span>`; }
function emailMarkup(order) {
 if (order.status==='email') return `<div class="email-preview"><div class="mail-meta">DEMO-E-MAIL · An: ${esc(order.email)}<br>Betreff: Bestätige deine E-Mail · ${esc(order.id)}</div><h3>Ein letzter Klick vor der Zielgeraden.</h3><p>Hallo ${esc(order.name)}, bestätige bitte deine E-Mail-Adresse für deine Reservierung von ${order.qty} ${order.type==='seated'?'Sitzplätzen':'Stehplatz-Tickets'}.</p><button class="button" data-action="verify-order" data-id="${esc(order.id)}">E-Mail in der Demo bestätigen</button><p class="small" style="margin-top:15px">Dieser Knopf simuliert den persönlichen Bestätigungslink aus einer E-Mail.</p></div>`;
 return `<div class="email-preview"><div class="mail-meta">DEMO-E-MAIL · An: ${esc(order.email)}<br>Betreff: Deine Zahlungsinformationen · ${esc(order.id)}</div><h3>Deine E-Mail ist bestätigt. Du bist fast dabei.</h3><p>Hallo ${esc(order.name)}, deine Reservierung ist eingegangen. Für ${order.qty} ${order.type==='seated'?'Sitzplätze':'Stehplatz-Tickets'} beträgt der Gesamtbetrag <strong>${money(order.amount)}</strong>.</p><dl class="review-list"><dt>Zahlungsreferenz</dt><dd>${esc(order.id)}</dd><dt>Empfänger</dt><dd>Maturaballkomitee · Demo</dd><dt>IBAN</dt><dd>Wird vom Finanzteam hinterlegt</dd></dl><div class="notice">Keine Überweisung vornehmen. Im Prototyp werden weder eine echte Bankverbindung noch ein Zahlungsauftrag verwendet. Nach verbuchter Zahlung wäre das Ticket gültig.</div></div>`;
}
function orderPage(id) {
 const o=state.orders.find(x=>x.id===id&&!x.seed);
 if (!o) return `${header('tickets')}<main id="main" class="container section"><div class="empty">Diese Demo-Reservierung wurde nicht gefunden.<br><a href="#tickets" class="text-link">Zur Ticketbuchung</a></div></main>${footer()}`;
 const pending=o.status==='email';
 return `${header('tickets')}<main id="main" class="container"><div class="page-head"></div><div class="booking-layout"><section class="panel status-card"><div class="success-icon">${icon(pending?'mail':o.status==='paid'?'ticket':'check')}</div>${badge(o.status)}<h1 style="margin-top:17px">${pending?'Ab in dein Postfach.':o.status==='paid'?'Dein Platz ist gesichert.':o.status==='cancelled'?'Reservierung storniert.':'E-Mail bestätigt.'}</h1><p class="small muted">${pending?`Wir haben eine Demo-Bestätigung für <strong>${esc(o.email)}</strong> vorbereitet. Bestätige sie unten, um deine Zahlungsinformationen zu erhalten.`:o.status==='paid'?'Die Demo-Zahlung ist als eingegangen markiert. Dein Ticket ist jetzt im Status „Bezahlt“.':o.status==='cancelled'?'Deine Plätze sind in der Demo wieder freigegeben.':'Die zweite Demo-E-Mail mit deinen Zahlungsinformationen findest du unten.'}</p>${o.status!=='cancelled'?emailMarkup(o):''}<a class="button light" style="margin-top:22px" href="#account">Meine Tickets ansehen</a></section><aside class="summary"><span class="eyebrow">Deine Reservierung</span><h2>${esc(o.id)}</h2><div class="summary-row"><span>${o.qty} × ${o.type==='seated'?'Sitzplatz':'Stehplatz'}</span><span>${money(o.amount)}</span></div>${o.seats.map(s=>`<div class="summary-row"><span>${esc(seatLabel(s))}</span></div>`).join('')}<div class="summary-total"><span>Gesamt</span><strong>${money(o.amount)}</strong></div><p>Demo-Buchung · Nur in diesem Browser gespeichert.</p></aside></div></main>${footer()}`;
}
function accountPage() {
 const orders=state.orders.filter(o=>!o.seed&&(!user||o.mode==='guest'||o.email===user.email)).slice().reverse();
 return `${header('account')}<main class="container" id="main"><div class="page-head"><span class="eyebrow">Deine persönliche Startaufstellung</span><h1>${user?`Hallo, ${esc(user.name.split(' ')[0])}.`:'Deine Tickets.'}</h1><p>${user?`Schüler-Demokonto · ${esc(user.email)}`:'Hier findest du die Demo-Buchungen dieses Browsers. Ein Account ist für Gastbuchungen nicht nötig.'}</p>${user?'<button class="text-link" data-action="logout">Vom Demokonto abmelden</button>':'<button class="text-link" data-action="login">Mit Schul-E-Mail anmelden</button>'}</div><div class="orders-list">${orders.length?orders.map(o=>`<article class="order-card"><div>${badge(o.status)}<h2>${o.qty} × ${o.type==='seated'?'Sitzplatz':'Stehplatz'}</h2><p>${esc(o.id)} · ${esc(o.name)}<br>${esc(o.email)}</p>${o.seats.length?`<p class="muted">${o.seats.map(s=>esc(seatLabel(s))).join('<br>')}</p>`:''}</div><div><p><strong>${money(o.amount)}</strong></p><a class="button compact ${o.status==='email'?'':'light'}" href="#order/${esc(o.id)}">${o.status==='email'?'E-Mail bestätigen':'Details ansehen'}</a></div></article>`).join(''):`<div class="empty">${icon('ticket')}<p>Dein Abend wartet noch auf dich.<br>Du hast hier noch keine Demo-Tickets reserviert.</p><a class="button" href="#tickets">Tickets auswählen</a></div>`}</div></main>${footer()}`;
}
function galleryPage() {
 return `${header('gallery')}<main class="container" id="main"><div class="page-head"><span class="eyebrow">Ein Blick in den Rückspiegel</span><h1>Erinnerungen mit <span class="serif">Vollgas.</span></h1><p>Der Platz für die schönsten Fotos unseres letzten Maturaballs. Bis die freigegebenen Originalbilder vorliegen, zeigen wir eigene Illustrationen.</p><div class="notice">Alle drei Motive sind Illustrationsplatzhalter. Sie zeigen keine tatsächlichen Gäste oder Säle des letzten Balls. Die spätere Fotogalerie benötigt freigegebene Bilder und die Nennung der Fotograf:innen.</div></div><div class="gallery-grid">${memories.map(memoryCard).join('')}</div><section class="faq"><h2 style="font-size:2rem">Gut zu wissen.</h2><details><summary>Wann kommen die echten Ballfotos?</summary><p>Sobald das Ballkomitee freigegebene Fotos und die zugehörigen Bildnachweise bereitstellt, können die Platzhalter ersetzt werden.</p></details><details><summary>Darf ich die späteren Ballfotos weiterverwenden?</summary><p>Bei der echten Galerie werden die jeweiligen Nutzungsbedingungen der Fotograf:innen und die Hinweise zum Umgang mit Personenaufnahmen ergänzt.</p></details></section></main>${footer()}`;
}
function adminStats() {
 const active=state.orders.filter(o=>o.status!=='cancelled');
 const confirmed=active.filter(o=>o.status==='paid'||o.status==='payment');
 const paid=active.filter(o=>o.status==='paid');
 const open=active.filter(o=>o.status==='payment');
 return {active,confirmed,paid,open,unverified:active.filter(o=>o.status==='email')};
}
function metrics() {
 const s=adminStats();
 return `<div class="metrics"><article class="metric">${icon('ticket')}<span class="metric-label">Bezahlte Tickets</span><strong>${countTickets(s.paid)}</strong><small>${s.paid.length} bezahlte Buchungen</small></article><article class="metric">${icon('wallet')}<span class="metric-label">Zahlungseingänge</span><strong>${money(sumAmount(s.paid))}</strong><small>Nur als bezahlt markierte Beträge</small></article><article class="metric">${icon('clock')}<span class="metric-label">Offene Zahlungen</span><strong>${money(sumAmount(s.open))}</strong><small>${s.open.length} bestätigte Reservierungen</small></article><article class="metric">${icon('mail')}<span class="metric-label">E-Mail unbestätigt</span><strong>${s.unverified.length}</strong><small>${countTickets(s.unverified)} Tickets noch unbestätigt</small></article></div>`;
}
function charts() {
 const s=adminStats();
 const standing=countTickets(s.confirmed.filter(o=>o.type==='standing'));
 const seated=countTickets(s.confirmed.filter(o=>o.type==='seated'));
 const all=standing+seated;
 const dayMap=new Map();
 s.confirmed.forEach(o=>{
  const key=o.created.slice(0,10);dayMap.set(key,(dayMap.get(key)||0)+o.qty);
 });
 const days=[...dayMap.keys()].sort().slice(-7);
 const max=Math.max(1,...days.map(d=>dayMap.get(d)));
 return `<div class="admin-charts"><section class="chart-card"><div class="card-title"><h2>Bestätigte Tickets im Verlauf</h2><span>Letzte ${days.length} Buchungstage</span></div><div class="bar-chart" role="img" aria-label="${esc(days.map(d=>`${d}: ${dayMap.get(d)} Tickets`).join(', '))}">${days.map(d=>`<div class="bar-col"><span class="bar-value">${dayMap.get(d)}</span><div class="bar" style="height:${Math.max(2,dayMap.get(d)/max*135)}px"></div><span class="bar-label">${new Intl.DateTimeFormat('de-AT',{day:'2-digit',month:'2-digit'}).format(new Date(d+'T12:00:00'))}</span></div>`).join('')}</div><p class="chart-foot">Bezahlte Tickets und Reservierungen mit bestätigter E-Mail.</p></section><section class="chart-card"><div class="card-title"><h2>Ticketverteilung</h2><span>Bestätigte Tickets</span></div><div class="donut-row"><div class="donut" style="background:conic-gradient(var(--primary) 0 ${all?standing/all*100:0}%,var(--yellow) ${all?standing/all*100:0}% 100%)" role="img" aria-label="${standing} Stehplätze und ${seated} Sitzplätze"><span>${all}<small>Tickets gesamt</small></span></div><div class="chart-legend"><p><i></i>Stehplatz <strong>${standing}</strong></p><p><i class="yellow"></i>Sitzplatz <strong>${seated}</strong></p></div></div><p class="chart-foot">Sitzplatzbuchungen enthalten die Saal- und Platzzuordnung.</p></section></div>`;
}
function filteredOrders() {
 const term=adminSearch.toLocaleLowerCase('de-AT');
 return state.orders.filter(o=>(adminFilter==='all'||o.status===adminFilter)&&(!term||`${o.id} ${o.name} ${o.email}`.toLocaleLowerCase('de-AT').includes(term))).slice().reverse();
}
function orderRows() {
 const orders=filteredOrders();
 return orders.length?orders.map(o=>`<tr><td><strong>${esc(o.id)}</strong><small>${o.seed?'Beispielbuchung':'Deine Demo-Buchung'}</small></td><td>${esc(o.name)}<small>${esc(o.email)}</small></td><td>${o.qty} × ${o.type==='seated'?'Sitzplatz':'Stehplatz'}</td><td>${money(o.amount)}</td><td>${badge(o.status)}</td><td><button class="table-action" data-action="admin-order" data-id="${esc(o.id)}">Details</button></td></tr>`).join(''):'<tr><td colspan="6">Keine Buchungen für diese Suche gefunden.</td></tr>';
}
function ordersTable() {
 return `<section class="table-card"><div class="table-toolbar"><h2>Alle Buchungen</h2><div class="filters"><input id="admin-search" class="search" aria-label="Buchungen durchsuchen" placeholder="Name, E-Mail oder Buchungsnr." value="${esc(adminSearch)}"><select id="admin-filter" class="filter-select" aria-label="Nach Status filtern"><option value="all">Alle Status</option>${Object.entries(statusText).map(([v,l])=>`<option value="${v}" ${adminFilter===v?'selected':''}>${l}</option>`).join('')}</select></div></div><div class="table-scroll" tabindex="0" role="region" aria-label="Buchungen – horizontal scrollbar"><table><thead><tr><th>Buchung</th><th>Name / E-Mail</th><th>Tickets</th><th>Betrag</th><th>Status</th><th>Aktion</th></tr></thead><tbody id="order-rows">${orderRows()}</tbody></table></div><p class="table-count" id="table-count">${filteredOrders().length} von ${state.orders.length} Buchungen · ausschließlich Demo-Daten</p></section>`;
}
function capacityPanel() {
 const s=adminStats();
 const standing=countTickets(s.active.filter(o=>o.type==='standing'));
 return `<div class="stat-block"><section class="chart-card"><div class="card-title"><h2>Auslastung nach Bereich</h2><span>Beispielkapazitäten</span></div>${[{name:'Stehplätze',used:standing,total:STANDING_CAPACITY},...HALLS.map((name,hall)=>({name,used:s.active.reduce((n,o)=>n+o.seats.filter(x=>x.hall===hall).length,0),total:32}))].map(x=>`<div class="progress-row"><p><span>${x.name}</span><span>${x.used} / ${x.total}</span></p><div class="progress-track"><div class="progress-fill" style="width:${Math.min(100,x.used/x.total*100)}%"></div></div></div>`).join('')}<p class="small muted">Inklusive unbestätigter Demo-Reservierungen. Echte Kapazitäten und Reservierungsfristen müssen festgelegt werden.</p></section><section class="chart-card"><div class="card-title"><h2>Abstimmung fürs Finanzteam</h2></div><dl class="review-list"><dt>Bereits eingegangene Zahlungen</dt><dd>${money(sumAmount(s.paid))}</dd><dt>Ausstehend nach E-Mail-Bestätigung</dt><dd>${money(sumAmount(s.open))}</dd><dt>Potenzial unbestätigter Reservierungen</dt><dd>${money(sumAmount(s.unverified))} · kein Zahlungseingang</dd><dt>Stornierte Buchungen</dt><dd>${state.orders.filter(o=>o.status==='cancelled').length}</dd></dl><div class="notice">Zahlungseingänge werden in der Demo manuell markiert. Es gibt keine Bankanbindung. Der CSV-Export berücksichtigt die aktuelle Suche und den Statusfilter.</div><button class="button light" data-action="export">${icon('download')} CSV exportieren</button></section></div>`;
}
function adminPage() {
 return `${header('admin')}<main id="main" class="admin-shell"><aside class="admin-side"><span class="eyebrow">Ballkomitee</span>${[['overview','chart','Übersicht'],['orders','ticket','Buchungen'],['finance','wallet','Finanzen & Säle']].map(([tab,ic,label])=>`<button class="side-link ${adminTab===tab?'active':''}" data-action="admin-tab" data-tab="${tab}">${icon(ic)}${label}</button>`).join('')}<button class="side-link" data-action="inbox">${icon('mail')}Demo-Postfach</button><div class="side-note">FINANZTEAM · DEMO<br>Dieser Bereich ist frei zugänglich und dient nur zur Vorschau.<br><br><a href="#home" class="text-link">Zur Ballwebsite</a></div></aside><section class="admin-main"><div class="admin-title"><div><h1>${adminTab==='orders'?'Buchungen im Blick.':adminTab==='finance'?'Zahlen auf der Zielgeraden.':'Alles auf einen Blick.'}</h1><p>Das Cockpit für euer Finanzteam · HTL Leonding Maturaball</p></div><button class="button light compact" data-action="export">${icon('download')} CSV exportieren</button></div><p class="admin-notice">${icon('info')} Offene Admin-Demo mit Beispieldaten. Kein geschützter Verwaltungsbereich.</p><div class="hall-tabs admin-mobile-tabs"><button class="pill ${adminTab==='overview'?'active':''}" data-action="admin-tab" data-tab="overview">Übersicht</button><button class="pill ${adminTab==='orders'?'active':''}" data-action="admin-tab" data-tab="orders">Buchungen</button><button class="pill ${adminTab==='finance'?'active':''}" data-action="admin-tab" data-tab="finance">Finanzen & Säle</button></div>${metrics()}${adminTab==='overview'?charts():adminTab==='finance'?capacityPanel():'<div style="height:22px"></div>'}${ordersTable()}</section></main>${footer()}`;
}
function render(scroll=false) {
 const [page,id]=route();
 const pages={home:homePage,tickets:bookingPage,gallery:galleryPage,account:accountPage,admin:adminPage,order:()=>orderPage(id)};
 app.innerHTML=(pages[page]||homePage)();
 document.title=`${({home:'5 Jahre auf der Überholspur',tickets:'Tickets & Plätze',gallery:'Rückblick',account:'Meine Tickets',admin:'Finanzdashboard',order:'Deine Reservierung'})[page]||'Maturaball'} · HTL Leonding`;
 if(scroll)window.scrollTo({top:0,behavior:'instant'});
}
function showModal(html,kind='',wide=false) {
 if (!modalRoot.firstChild) priorFocus=document.activeElement;
 modalKind=kind;
 modalRoot.innerHTML=`<div class="modal-overlay"><section class="modal ${wide?'wide':''}" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button class="modal-close" data-action="close-modal" aria-label="Dialog schließen">${icon('close')}</button>${html}</section></div>`;
 document.body.style.overflow='hidden';
 requestAnimationFrame(()=>modalRoot.querySelector('input,button,a,select')?.focus());
}
function closeModal() {
 modalRoot.innerHTML='';modalKind='';document.body.style.overflow='';
 if(priorFocus?.isConnected)priorFocus.focus();
}
function loginModal(purpose='account') {
 loginPurpose=purpose;
 showModal(`<span class="eyebrow">Dein Schülerzugang</span><h2 id="modal-title">Willkommen im <span class="serif">Team.</span></h2><p>Melde dich mit deiner Schul-E-Mail an. Wir simulieren dafür einen persönlichen Anmeldelink.</p><form id="login-form"><label class="field"><span>Vor- und Nachname</span><input name="name" required autocomplete="name" placeholder="Dein Name" maxlength="100"></label><label class="field"><span>Schul-E-Mail-Adresse</span><input name="email" required type="email" autocomplete="email" placeholder="name@htl-leonding.ac.at" maxlength="180"><small>Demo-Domain: htl-leonding.ac.at, auch mit Subdomain. Kein echter Schul-Login.</small></label><div id="login-error" class="error" role="alert"></div><button class="button full" type="submit">Demo-Anmeldelink anfordern</button></form><div class="modal-footer">Ohne Schulaccount? <button class="text-link" data-action="login-guest">Als Gast Tickets buchen</button></div>`,'login');
}
function inboxModal() {
 const mail=state.mail.slice().reverse();
 showModal(`<span class="eyebrow">Nur in diesem Browser</span><h2 id="modal-title">Dein Demo-Postfach.</h2><p>Diese Nachrichten simulieren den E-Mail-Ablauf. Es wird keine echte E-Mail versendet.</p>${mail.length?mail.map(m=>`<article style="border-top:1px solid var(--line);padding:18px 0"><span class="badge">${m.kind==='verify'?'E-Mail bestätigen':m.kind==='login'?'Schüleranmeldung':'Zahlungsinformationen'}</span><h3 style="font-family:var(--body);font-size:.9rem;margin:12px 0 8px">${m.kind==='verify'?'Ein letzter Klick vor der Zielgeraden.':m.kind==='login'?'Dein Zugang zum Schülerkonto.':'Deine Reservierung ist bestätigt.'}</h3><p style="font-size:.72rem;margin-bottom:12px">An: ${esc(m.email)}${m.orderId?` · ${esc(m.orderId)}`:''}</p>${m.kind==='login'?`<button class="button light compact" data-action="confirm-login" data-mail-id="${esc(m.id)}" ${m.used?'disabled':''}>${m.used?'Anmeldelink bereits verwendet':'Demo-Anmeldung bestätigen'}</button>`:`<a class="button light compact" href="#order/${esc(m.orderId)}" data-action="open-order-mail">${m.kind==='verify'?'Zur E-Mail-Bestätigung':'Zahlungsinfos ansehen'}</a>`}</article>`).join(''):'<div class="empty">Noch keine Demo-Nachrichten. Starte mit einer Ticketreservierung.</div>'}`,'inbox');
}
function legalModal(tab) {
 const privacy=tab==='privacy';
 showModal(`<span class="eyebrow">Transparent bis ins Detail</span><h2 id="modal-title">${privacy?'Datenschutzhinweise.':'Impressum & Bildrechte.'}</h2><div class="legal-content">${privacy?`<p>Dies ist ein privater Design- und Funktionsprototyp. Name, E-Mail-Adresse, Demo-Buchungen und Demo-Nachrichten werden ausschließlich im localStorage dieses Browsers gespeichert. Die Demo-Anmeldung liegt im sessionStorage. Es gibt keine echte Anmeldung, keinen E-Mail-Versand, keine Zahlungsabwicklung und kein Tracking.</p><p>Die Dateien und Schriftarten werden vom gleichen Hosting-Anbieter geladen. Bei Abruf des gehosteten Prototyps können technisch notwendige Verbindungsdaten beim Hosting-Anbieter anfallen. Externe Links öffnen die jeweilige Website.</p><h3>Deine Demo-Daten entfernen</h3><p>Mit dem folgenden Knopf werden sämtliche lokalen Buchungen und Demo-Anmeldungen gelöscht und die Beispielbuchungen neu eingesetzt.</p><button class="button light" data-action="reset-confirm">Lokale Demo zurücksetzen</button><h3>Vor dem Echtbetrieb</h3><p>Verantwortliche Stelle, Kontakt, Zwecke und Rechtsgrundlagen, Speicherdauer, Dienstleister und Betroffenenrechte müssen für den tatsächlichen Betrieb ergänzt werden. Dieser Text ist kein fertiger Datenschutzhinweis für einen Ticketshop.</p>`:`<h3>Projektstatus</h3><p>Konzept für den Maturaball der HTL Leonding. Diese Vorschau ist kein offizieller Ticketshop. Veranstalter, verantwortliche Personen, Kontaktadresse und rechtliche Pflichtangaben sind vom Ballkomitee noch zu ergänzen. Die <a href="https://www.htl-leonding.at/" target="_blank" rel="noopener noreferrer" class="text-link">Schulhomepage</a> ist extern verlinkt.</p><h3>Eigene Gestaltung</h3><p>Fahrzeugmotiv und Ballillustrationen wurden für diesen Prototyp als eigene SVG-Grafiken erstellt. Das Fahrzeug trägt kein Markenlogo. Das bereitgestellte Moodboard dient als Stilreferenz; dessen Fahrzeugfoto und Schriftdateien wurden nicht übernommen.</p><h3>Schriften</h3><p>Anton und Poppins werden lokal eingebunden. Beide stehen unter der SIL Open Font License 1.1. <a href="assets/Anton-OFL.txt" target="_blank" rel="noopener" class="text-link">Lizenz Anton</a> · <a href="assets/Poppins-OFL.txt" target="_blank" rel="noopener" class="text-link">Lizenz Poppins</a>. Die geschwungenen Akzente verwenden Telma von Fontshare unter der <a href="assets/Telma-FFL.txt" target="_blank" rel="noopener" class="text-link">ITF Free Font License</a>.</p><h3>Ballfotos & Namen</h3><p>Es werden keine echten Fotos des letzten Balls verwendet. Vor dem Einsetzen sind die Nutzungsrechte, Bildnachweise und die erforderlichen Freigaben für Personenaufnahmen zu klären. Der Titel „CARS“ wird ausschließlich typografisch im Automobil-Thema eingesetzt; es werden keine Filmfiguren, Filmlogos oder Fahrzeugmarken verwendet. Die finale Titel- und Veranstalterfreigabe steht noch aus.</p>`}</div>`,'legal',true);
}
function adminOrderModal(id) {
 const o=state.orders.find(x=>x.id===id);if(!o)return;
 showModal(`<span class="eyebrow">Finanzteam · Demo-Buchung</span><h2 id="modal-title">${esc(o.id)}</h2>${badge(o.status)}<dl class="review-list"><dt>Name / E-Mail</dt><dd>${esc(o.name)}<br>${esc(o.email)}</dd><dt>Tickets / Betrag</dt><dd>${o.qty} × ${o.type==='seated'?'Sitzplatz':'Stehplatz'} · ${money(o.amount)}</dd>${o.seats.length?`<dt>Plätze</dt><dd>${o.seats.map(s=>esc(seatLabel(s))).join('<br>')}</dd>`:''}<dt>Zugang</dt><dd>${o.mode==='student'?'Schüler-Demokonto':'Gast'}</dd></dl>${o.status==='email'?'<div class="notice">Die E-Mail muss zuerst im Demo-Postfach bestätigt werden. Eine unbestätigte Reservierung kann nicht als bezahlt markiert werden.</div>':''}${o.status==='payment'?`<button class="button full" data-action="mark-paid-confirm" data-id="${esc(o.id)}">Zahlungseingang erfassen</button>`:''}${o.status==='paid'?'<div class="notice green">Der Zahlungseingang ist in der Demo erfasst.</div>':''}${o.status!=='cancelled'?`<button class="button light full" style="margin-top:12px" data-action="cancel-confirm" data-id="${esc(o.id)}">Demo-Buchung stornieren</button>`:'<div class="notice">Diese Buchung wurde storniert. Ihre Plätze sind freigegeben.</div>'}`,'admin-order');
}
function placeOrder() {
 if(bookingStep!==3||!draft.consent||!draft.name||!draft.email||quantity()<1)return;
 if(draft.mode==='student'&&(!user||user.email!==draft.email)){bookingStep=2;render();toast('Bitte melde dich zuerst mit deiner Schul-E-Mail an.');return;}
 if(draft.type==='seated'&&draft.seats.some(s=>occupiedSeat(s.hall,s.table,s.seat))){bookingStep=1;draft.seats=draft.seats.filter(s=>!occupiedSeat(s.hall,s.table,s.seat));render();toast('Ein Platz ist inzwischen belegt. Bitte prüfe deine Auswahl.');return;}
 if(draft.type==='standing'&&draft.qty>remainingTickets('standing')){toast('Für diese Auswahl sind zu wenige Stehplätze frei.');return;}
 const id=`BALL-${crypto.randomUUID().slice(0,8).toUpperCase()}`;
 const order={id,name:draft.name.trim(),email:draft.email.trim().toLowerCase(),mode:draft.mode,type:draft.type,qty:quantity(),seats:draft.type==='seated'?draft.seats.map(s=>({...s})):[],amount:total(),status:'email',created:new Date().toISOString(),seed:false};
 state.orders.push(order);state.mail.push({id:crypto.randomUUID(),kind:'verify',email:order.email,orderId:id,created:new Date().toISOString()});save();
 draft={type:'standing',qty:1,seats:[],hall:0,mode:user?'student':'guest',name:user?.name||'',email:user?.email||'',consent:false};bookingStep=1;
 location.hash=`order/${id}`;
}
function verifyOrder(id) {
 const o=state.orders.find(x=>x.id===id&&!x.seed);
 if(!o||o.status!=='email'){toast('Diese Reservierung wurde bereits bearbeitet.');return;}
 o.status='payment';state.mail.push({id:crypto.randomUUID(),kind:'payment',email:o.email,orderId:id,created:new Date().toISOString()});save();closeModal();render();toast('E-Mail bestätigt. Die Zahlungsinformationen sind im Demo-Postfach.');
}
function csvCell(value) {
 let safe=String(value??'');
 if(/^[=+\-@\t\r\n]/.test(safe))safe="'"+safe;
 return '"'+safe.replace(/"/g,'""')+'"';
}
function exportCSV() {
 const rows=[['Buchungsnummer','Name','E-Mail','Zugang','Ticketart','Anzahl','Betrag EUR','Status','Plätze','Erstellt','Datenart'],...filteredOrders().map(o=>[o.id,o.name,o.email,o.mode==='student'?'Schüler':'Gast',o.type==='seated'?'Sitzplatz':'Stehplatz',o.qty,o.amount.toFixed(2).replace('.',','),statusText[o.status],o.seats.map(seatLabel).join(' | '),o.created,o.seed?'Beispiel':'Demo-Buchung'])];
 const blob=new Blob(['\uFEFF'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`maturaball-demo-buchungen-${new Date().toISOString().slice(0,10)}.csv`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(`${rows.length-1} Buchungen als CSV exportiert.`);
}

document.addEventListener('click',event=>{
 const el=event.target.closest('[data-action]');
 if(!el){if(event.target.classList.contains('modal-overlay'))closeModal();return;}
 const {action}=el.dataset;
 switch(action){
  case 'menu': {const menu=document.getElementById('mobile-menu');menu.hidden=!menu.hidden;el.setAttribute('aria-expanded',String(!menu.hidden));el.setAttribute('aria-label',menu.hidden?'Menü öffnen':'Menü schließen');break;}
  case 'account': if(user)location.hash='account';else loginModal();break;
  case 'login':loginModal();break;
  case 'close-modal':closeModal();break;
  case 'legal':legalModal(el.dataset.tab);break;
  case 'inbox':inboxModal();break;
  case 'open-order-mail':closeModal();break;
  case 'start-ticket':draft.type=el.dataset.type;bookingStep=1;location.hash='tickets';if(route()[0]==='tickets')render();break;
  case 'ticket-type':draft.type=el.dataset.type;render();break;
  case 'qty':draft.qty=Math.max(1,Math.min(6,remainingTickets('standing'),draft.qty+Number(el.dataset.delta)));render();break;
  case 'hall':draft.hall=Number(el.dataset.hall);render();break;
  case 'seat':{
   const seat={hall:draft.hall,table:Number(el.dataset.table),seat:Number(el.dataset.seat)};
   const idx=draft.seats.findIndex(s=>s.hall===seat.hall&&s.table===seat.table&&s.seat===seat.seat);
   if(idx>=0)draft.seats.splice(idx,1);else if(draft.seats.length<6&&!occupiedSeat(seat.hall,seat.table,seat.seat))draft.seats.push(seat);else{toast('Du kannst bis zu 6 Sitzplätze pro Buchung wählen.');break;}
   render();break;
  }
  case 'booking-next':if(selectionAvailable()){bookingStep=2;render(true);}break;
  case 'booking-back':bookingStep=Math.max(1,bookingStep-1);render(true);break;
  case 'guest':draft.mode='guest';draft.consent=false;if(user){draft.name='';draft.email='';}render();break;
  case 'student':draft.mode='student';draft.consent=false;if(user){draft.name=user.name;draft.email=user.email;render();}else{render();loginModal('checkout');}break;
  case 'login-guest':closeModal();draft.mode='guest';if(route()[0]==='tickets'){render();}else location.hash='tickets';break;
  case 'confirm-login':{
   const m=state.mail.find(x=>x.id===el.dataset.mailId&&x.kind==='login');
   if(!m||m.used)return;
   m.used=true;setUser({name:m.name,email:m.email});draft.mode='student';draft.name=m.name;draft.email=m.email;draft.consent=false;save();closeModal();
   if(loginPurpose==='checkout'){bookingStep=2;render();}else{location.hash='account';render();}toast('Du bist im Schüler-Demokonto angemeldet.');break;
  }
  case 'logout':setUser(null);draft.mode='guest';draft.name='';draft.email='';draft.consent=false;render();toast('Vom Demokonto abgemeldet.');break;
  case 'place-order':placeOrder();break;
  case 'verify-order':verifyOrder(el.dataset.id);break;
  case 'admin-tab':adminTab=el.dataset.tab;render();break;
  case 'admin-order':adminOrderModal(el.dataset.id);break;
  case 'mark-paid-confirm':{
   const o=state.orders.find(x=>x.id===el.dataset.id&&x.status==='payment');if(!o)break;
   showModal(`<span class="eyebrow">Zahlungsabgleich</span><h2 id="modal-title">Zahlung eingegangen?</h2><p>Demo-Buchung <strong>${esc(o.id)}</strong> für <strong>${money(o.amount)}</strong> als bezahlt markieren? Diese Aktion simuliert den manuellen Bankabgleich.</p><button class="button full" data-action="mark-paid" data-id="${esc(o.id)}">Ja, Demo-Zahlung erfassen</button>`,'payment-confirm');break;
  }
  case 'mark-paid':{
   const o=state.orders.find(x=>x.id===el.dataset.id&&x.status==='payment');if(!o)break;o.status='paid';save();closeModal();render();toast('Demo-Zahlung erfasst. Die Kennzahlen sind aktualisiert.');break;
  }
  case 'cancel-confirm':{
   const o=state.orders.find(x=>x.id===el.dataset.id);if(!o||o.status==='cancelled')break;
   showModal(`<span class="eyebrow">Reservierung aufheben</span><h2 id="modal-title">Buchung stornieren?</h2><p>Die Demo-Buchung <strong>${esc(o.id)}</strong> wird storniert. Ihre Plätze werden wieder freigegeben.${o.status==='paid'?' Eine mögliche Rückzahlung wird hier nicht ausgeführt.':''}</p><button class="button full" data-action="cancel-order" data-id="${esc(o.id)}">Demo-Buchung stornieren</button>`,'cancel-confirm');break;
  }
  case 'cancel-order':{const o=state.orders.find(x=>x.id===el.dataset.id);if(!o)break;o.status='cancelled';save();closeModal();render();toast('Demo-Buchung storniert und Plätze freigegeben.');break;}
  case 'export':exportCSV();break;
  case 'memory':{const m=memories[Number(el.dataset.index)];showModal(`<h2 id="modal-title">${m.title}</h2><img class="lightbox-image" src="assets/${m.file}" alt="Eigene Ballillustration als Fotoplatzhalter"><p>Illustrationsvorschau · Hier folgt ein freigegebenes Foto des letzten Maturaballs mit Bildnachweis.</p><div style="display:flex;gap:10px"><button class="button light compact" data-action="memory" data-index="${(Number(el.dataset.index)+2)%3}">Vorheriges Motiv</button><button class="button light compact" data-action="memory" data-index="${(Number(el.dataset.index)+1)%3}">Nächstes Motiv</button></div>`,'memory',true);break;}
  case 'reset-confirm':showModal('<h2 id="modal-title">Demo zurücksetzen?</h2><p>Deine lokalen Testbuchungen, Demo-E-Mails und die Demo-Anmeldung werden gelöscht. Die ursprünglichen Beispielbuchungen werden wiederhergestellt.</p><button class="button full" data-action="reset">Demo-Daten jetzt zurücksetzen</button>','reset');break;
  case 'reset':state={orders:seedOrders(),mail:[]};setUser(null);draft={type:'standing',qty:1,seats:[],hall:0,mode:'guest',name:'',email:'',consent:false};bookingStep=1;adminSearch='';adminFilter='all';save();closeModal();location.hash='home';render(true);toast('Die lokale Demo wurde zurückgesetzt.');break;
 }
});
document.addEventListener('submit',event=>{
 if(event.target.id==='contact-form'){
  event.preventDefault();const f=new FormData(event.target);draft.name=String(f.get('name')).trim();draft.email=String(f.get('email')).trim().toLowerCase();draft.consent=f.get('consent')==='on';
  if(!draft.name){toast('Bitte gib deinen Namen an.');return;}
  if(draft.mode==='student'&&(!user||draft.email!==user.email)){loginModal('checkout');return;}
  bookingStep=3;render(true);
 }
 if(event.target.id==='login-form'){
  event.preventDefault();const f=new FormData(event.target);const name=String(f.get('name')).trim(),email=String(f.get('email')).trim().toLowerCase();
  if(!name||!/^[^@\s]+@(?:[a-z0-9-]+\.)*htl-leonding\.ac\.at$/i.test(email)){document.getElementById('login-error').textContent='Bitte gib deinen Namen und eine E-Mail der Demo-Schuldomain htl-leonding.ac.at an.';return;}
  const mail={id:crypto.randomUUID(),kind:'login',name,email,created:new Date().toISOString(),used:false};state.mail.push(mail);save();loginRequest=mail;
  showModal(`<span class="eyebrow">Dein Schülerzugang</span><h2 id="modal-title">Post für dich.</h2><p>Der Anmeldelink für <strong>${esc(email)}</strong> liegt im Demo-Postfach. Es wird keine echte Nachricht verschickt.</p><div class="email-preview"><div class="mail-meta">DEMO-E-MAIL · Schüleranmeldung</div><h3>Hallo ${esc(name)}, willkommen zurück.</h3><p>Bestätige deine Demo-Anmeldung, um mit deiner Schul-E-Mail fortzufahren.</p><button class="button full" data-action="confirm-login" data-mail-id="${esc(mail.id)}">Demo-Anmeldung bestätigen</button></div><div class="modal-footer">Ein echter Schulzugang benötigt eine serverseitige Anmeldung. Diese Vorschau prüft nur die eingegebene Domain.</div>`,'login-mail');
 }
});
document.addEventListener('input',event=>{
 if(event.target.id==='admin-search'){adminSearch=event.target.value;document.getElementById('order-rows').innerHTML=orderRows();document.getElementById('table-count').textContent=`${filteredOrders().length} von ${state.orders.length} Buchungen · ausschließlich Demo-Daten`;}
 if(event.target.closest('#contact-form')){
  if(event.target.name==='name')draft.name=event.target.value;
  if(event.target.name==='email')draft.email=event.target.value;
  if(event.target.name==='consent')draft.consent=event.target.checked;
 }
});
document.addEventListener('change',event=>{
 if(event.target.id==='admin-filter'){adminFilter=event.target.value;document.getElementById('order-rows').innerHTML=orderRows();document.getElementById('table-count').textContent=`${filteredOrders().length} von ${state.orders.length} Buchungen · ausschließlich Demo-Daten`;}
});
document.addEventListener('keydown',event=>{
 if(!modalRoot.firstChild)return;
 if(event.key==='Escape'){closeModal();return;}
 if(event.key==='Tab'){
  const nodes=[...modalRoot.querySelectorAll('button:not(:disabled),a[href],input,select,[tabindex="0"]')].filter(x=>!x.hidden);
  const first=nodes[0],last=nodes[nodes.length-1];
  if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
  else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
 }
});
window.addEventListener('hashchange',()=>{closeModal();render(true);document.getElementById('main')?.setAttribute('tabindex','-1');document.getElementById('main')?.focus({preventScroll:true});});
window.addEventListener('storage',event=>{if(event.key===KEY){try{const next=JSON.parse(event.newValue);if(next&&Array.isArray(next.orders)&&Array.isArray(next.mail)){state=next;render();}}catch{}}});
render();
