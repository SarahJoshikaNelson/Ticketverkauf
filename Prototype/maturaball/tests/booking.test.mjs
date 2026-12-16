import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

const source=fs.readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');
function setup(){
 const listeners={};
 const makeElement=()=>({innerHTML:'',textContent:'',style:{},firstChild:null,isConnected:true,classList:{add(){},remove(){}},focus(){},setAttribute(){},querySelector(){return null},querySelectorAll(){return []}});
 const nodes=new Map(['app','modal-root','toast','main','order-rows','table-count','login-error'].map(k=>[k,makeElement()]));
 const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
 const context=vm.createContext({console,Intl,Date,Map,Set,JSON,String,Number,Math,Array,Object,RegExp,crypto:webcrypto,localStorage:storage(),sessionStorage:storage(),location:{hash:'#home'},setTimeout:()=>1,clearTimeout(){},requestAnimationFrame:f=>f(),FormData:class {constructor(form){this.data=form.values}get(k){return this.data[k]}},document:{getElementById:k=>nodes.get(k),activeElement:null,body:{style:{}},addEventListener:(name,fn)=>listeners[name]=fn},window:{scrollTo(){},addEventListener(){}}});
 vm.runInContext(source,context);
 return {run:code=>vm.runInContext(code,context),click:dataset=>listeners.click({target:{closest:()=>({dataset})}}),submit:(id,values)=>listeners.submit({preventDefault(){},target:{id,values}}),listeners,nodes};
}

test('Seed-Daten besitzen eindeutige Plätze und konsistente Finanzsummen',()=>{
 const a=setup();
 assert.equal(a.run('state.orders.length'),18);
 assert.equal(a.run('new Set(state.orders.flatMap(o=>o.seats.map(s=>`${s.hall}-${s.table}-${s.seat}`))).size'),12);
 assert.equal(a.run('state.orders.every(o=>o.amount===PRICES[o.type]*o.qty)'),true);
 assert.equal(a.run('sumAmount(adminStats().paid)'),920);
 assert.equal(a.run('countTickets(adminStats().paid)'),24);
 assert.equal(a.run('sumAmount(adminStats().open)'),495);
 assert.equal(a.run('adminStats().unverified.length'),2);
});

test('Gastbuchung erzeugt erst nach Bestätigung genau eine Zahlungs-E-Mail',()=>{
 const a=setup();
 a.run("draft={type:'standing',qty:2,seats:[],hall:0,mode:'guest',name:'Testgast',email:'test@example.invalid',consent:true};bookingStep=3;placeOrder();");
 assert.equal(a.run('state.orders.at(-1).status'),'email');
 assert.equal(a.run('state.orders.at(-1).amount'),70);
 assert.equal(a.run("state.mail.filter(m=>m.kind==='payment').length"),0);
 assert.equal(a.run("state.mail.filter(m=>m.kind==='verify').length"),1);
 assert.equal(a.run('sumAmount(adminStats().paid)'),920);
 a.run('verifyOrder(state.orders.at(-1).id);verifyOrder(state.orders.at(-1).id)');
 assert.equal(a.run('state.orders.at(-1).status'),'payment');
 assert.equal(a.run("state.mail.filter(m=>m.kind==='payment').length"),1);
 assert.equal(a.run('sumAmount(adminStats().open)'),565);
 assert.equal(a.run('sumAmount(adminStats().paid)'),920);
});

test('Sitzplätze werden summiert, gegen Konflikte geprüft und bei Storno freigegeben',()=>{
 const a=setup();
 a.run("draft={type:'seated',qty:1,seats:[{hall:0,table:4,seat:1},{hall:0,table:4,seat:2}],hall:0,mode:'guest',name:'Sitzgast',email:'sitz@example.invalid',consent:true};bookingStep=3;placeOrder();");
 assert.equal(a.run('state.orders.at(-1).qty'),2);
 assert.equal(a.run('state.orders.at(-1).amount'),90);
 assert.equal(a.run('occupiedSeat(0,4,1)'),true);
 a.run("draft={type:'seated',qty:1,seats:[{hall:0,table:4,seat:1}],hall:0,mode:'guest',name:'Konflikt',email:'konflikt@example.invalid',consent:true};bookingStep=3;placeOrder();");
 assert.equal(a.run('state.orders.length'),19);
 assert.equal(a.run('bookingStep'),1);
 assert.equal(a.run('draft.seats.length'),0);
 a.click({action:'cancel-order',id:a.run('state.orders.at(-1).id')});
 assert.equal(a.run('state.orders.at(-1).status'),'cancelled');
 assert.equal(a.run('occupiedSeat(0,4,1)'),false);
});

test('Nur E-Mail-bestätigte Reservierungen können als bezahlt markiert werden',()=>{
 const a=setup();
 a.click({action:'mark-paid',id:'DEMO-018'});
 assert.equal(a.run("state.orders.find(o=>o.id==='DEMO-018').status"),'email');
 a.click({action:'mark-paid',id:'DEMO-012'});
 assert.equal(a.run("state.orders.find(o=>o.id==='DEMO-012').status"),'paid');
 assert.equal(a.run('sumAmount(adminStats().paid)'),1060);
 assert.equal(a.run('sumAmount(adminStats().open)'),355);
});

test('Schülerbuchung setzt bestätigtes Demo-Konto voraus',()=>{
 const a=setup();
 a.run("draft={type:'standing',qty:1,seats:[],hall:0,mode:'student',name:'Schüler',email:'test@htl-leonding.ac.at',consent:true};bookingStep=3;placeOrder();");
 assert.equal(a.run('state.orders.length'),18);
 assert.equal(a.run('bookingStep'),2);
 a.submit('login-form',{name:'Schüler',email:'test@example.invalid'});
 assert.equal(a.run('state.mail.length'),0);
 a.submit('login-form',{name:'Schüler',email:'test@students.htl-leonding.ac.at'});
 assert.equal(a.run('state.mail.length'),1);
 assert.equal(a.run('user ?? null'),null);
 a.click({action:'confirm-login',mailId:a.run('state.mail[0].id')});
 assert.equal(a.run('user.email'),'test@students.htl-leonding.ac.at');
 assert.equal(a.run('state.mail[0].used'),true);
});

test('Sitzplatzauswahl ist auf sechs Plätze begrenzt',()=>{
 const a=setup();a.run("draft.type='seated';draft.hall=2");
 for(let seat=1;seat<=7;seat++)a.click({action:'seat',table:'4',seat:String(seat)});
 assert.equal(a.run('draft.seats.length'),6);
 a.click({action:'seat',table:'4',seat:'1'});
 assert.equal(a.run('draft.seats.length'),5);
});

test('Finanzfilter und Export beachten den Status; Eingaben werden maskiert',()=>{
 const a=setup();
 a.run("adminFilter='paid';adminSearch='alex'");
 assert.equal(a.run('filteredOrders().length'),1);
 a.run("adminSearch='keine-buchung'");
 assert.equal(a.run('filteredOrders().length'),0);
 assert.equal(a.run("esc('<img onerror=bad>')"),'&lt;img onerror=bad&gt;');
 assert.equal(a.run("csvCell('=1+1')"),'"\'=1+1"');
 assert.equal(a.run('csvCell(\'A"B\')'),'"A""B"');
});

test('Resttickets stimmen mit dem Saalplan überein und stehen auf Startseite und Buchung',()=>{
 const a=setup();
 assert.equal(a.run("remainingTickets('standing')"),572);
 assert.equal(a.run("remainingTickets('seated')"),84);
 for(let hall=0;hall<3;hall++)assert.equal(a.run(`remainingTickets('seated',${hall})`),28);
 assert.equal(a.run("HALLS.reduce((n,_,hall)=>n+remainingTickets('seated',hall),0)"),84);
 assert.equal(a.run("HALLS.flatMap((_,hall)=>[1,2,3,4].flatMap(table=>[1,2,3,4,5,6,7,8].map(seat=>!occupiedSeat(hall,table,seat)))).filter(Boolean).length"),84);
 for(const html of [a.run('homePage()'),a.run('bookingPage()')]){
  assert.match(html,/Noch <b>572<\/b> Standard-Tickets verfügbar/);
  assert.match(html,/Noch <b>84<\/b> Sitzplatz-Tickets verfügbar/);
 }
 const booking=a.run('bookingPage()');
 assert.match(booking,/Noch <strong>656<\/strong> Tickets verfügbar/);
 assert.match(booking,/id="ticket-verfuegbarkeit" role="status"/);
 const home=a.run('homePage()');
 assert.doesNotMatch(home,/ticket-verfuegbarkeit|intro-strip/);
 a.run("draft.type='seated';draft.hall=1");
 assert.match(a.run('bookingPage()'),/Spiegelsaal: <strong>28 von 32 Sitzplätzen/);
});

test('Reservierungen reduzieren Resttickets sofort, Bestätigung und Zahlung ziehen nicht erneut ab',()=>{
 const a=setup();
 a.run("draft={type:'standing',qty:3,seats:[],hall:0,mode:'guest',name:'Restticket-Test',email:'rest@example.invalid',consent:true};bookingStep=3;placeOrder();");
 assert.equal(a.run("remainingTickets('standing')"),569);
 assert.match(a.run('availabilityOverview()'),/Noch <strong>653<\/strong> Tickets verfügbar/);
 a.run('verifyOrder(state.orders.at(-1).id)');
 assert.equal(a.run("remainingTickets('standing')"),569);
 a.click({action:'mark-paid',id:a.run('state.orders.at(-1).id')});
 assert.equal(a.run("remainingTickets('standing')"),569);
 a.click({action:'cancel-order',id:a.run('state.orders.at(-1).id')});
 assert.equal(a.run("remainingTickets('standing')"),572);
 a.run("draft={type:'seated',qty:1,seats:[{hall:1,table:4,seat:1},{hall:1,table:4,seat:2}],hall:1,mode:'guest',name:'Saal-Test',email:'saal@example.invalid',consent:true};bookingStep=3;placeOrder();");
 assert.equal(a.run("remainingTickets('seated')"),82);
 assert.equal(a.run("remainingTickets('seated',1)"),26);
 assert.equal(a.run("remainingTickets('seated',0)"),28);
 a.click({action:'cancel-order',id:a.run('state.orders.at(-1).id')});
 assert.equal(a.run("remainingTickets('seated')"),84);
 assert.equal(a.run("remainingTickets('seated',1)"),28);
});

test('Ausverkaufte Tickets sind gesperrt; Restmengen werden nie negativ',()=>{
 const a=setup();
 a.run("state.orders=[{id:'AUSVERKAUFT',type:'standing',qty:600,status:'payment',seats:[]}]");
 assert.equal(a.run("remainingTickets('standing')"),0);
 assert.match(a.run("ticketPreview('standing')"),/data-type="standing" disabled>Ausverkauft/);
 a.click({action:'booking-next'});
 assert.equal(a.run('bookingStep'),1);
 assert.match(a.run('summary()'),/data-action="booking-next" disabled/);
 a.run('state.orders[0].qty=602');
 assert.equal(a.run("remainingTickets('standing')"),0);
 a.run('state.orders[0].qty=598;draft.qty=2');
 a.click({action:'qty',delta:'1'});
 assert.equal(a.run('draft.qty'),2);
 a.click({action:'booking-next'});
 assert.equal(a.run('bookingStep'),2);
 a.run("state.orders=[{id:'ALLE-SITZE',type:'seated',status:'paid',seats:HALLS.flatMap((_,hall)=>[1,2,3,4].flatMap(table=>[1,2,3,4,5,6,7,8].map(seat=>({hall,table,seat}))))}];draft.type='seated';draft.seats=[];bookingStep=1");
 assert.equal(a.run("remainingTickets('seated')"),0);
 assert.equal(a.run("remainingTickets('seated',2)"),0);
 assert.match(a.run("ticketPreview('seated')"),/data-type="seated" disabled>Ausverkauft/);
 a.click({action:'booking-next'});
 assert.equal(a.run('bookingStep'),1);
});
