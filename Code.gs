/**
 * Team Troy Training Portal — Google Apps Script API (manager edition)
 * ---------------------------------------------------------------------
 * The website (GitHub Pages) talks to this script; this script reads and writes the Google Sheet.
 *
 * SIGN-IN: managers sign in with Google through the small "Team Troy Sign-in" script (signin/Login.gs).
 * It hands the portal a Google identity token; the 'login' action below checks that token with Google,
 * checks the email against the "Managers" tab (managed in the portal's Settings), and returns a signed
 * 7-day session. Every request re-checks the Managers list, so removing someone locks them out at once.
 * The Google account that owns this script is always allowed, so it can't be locked out.
 *
 * ONE-TIME SETUP
 * 1. Deploy signin/Login.gs as its own Apps Script web app (see the notes in that file) and open its
 *    URL with ?setup=1 to see its "sign-in audience". Paste that into LOGIN_AUDIENCE below.
 * 2. Paste this file into Code.gs, check SHEET_ID, save, then run setup() once (Run ▶) and approve.
 * 3. Deploy → New deployment → Web app → Execute as: Me → Who has access: Anyone → Deploy.
 *    (Existing deployment: Deploy → Manage deployments → Edit → Version: New version → Deploy.)
 * 4. Copy the Web app URL (ends in /exec) into config.js → API_URL, and the sign-in URL → LOGIN_URL.
 */
const LOGIN_AUDIENCE = '675995317775-vlomcmubpbklontvccqj9ljc77flpdnq.apps.googleusercontent.com';
const SESSION_DAYS = 7;

// The "Team Troy Training Portal" Google Sheet (the long ID in its URL).
const SHEET_ID = '1IGhyXRyjX0BneNg94zqsoXRkriQJb2adwQIDbWqaSHQ';
function ss_() { return SpreadsheetApp.openById(SHEET_ID); }

const TABS = {
  team: { name: 'VA Team', headers: ['ID', 'Name', 'Role', 'Account', 'Start', 'Active', 'Email', 'AE ID'] },
  seating: { name: 'Seating', headers: ['Key', 'Value', 'Updated', 'By'] },
  clients: { name: 'Clients', headers: ['ID', 'VA ID', 'Client', 'Span', 'Shift', 'Status', 'Payment', 'Amount', 'Invoice Date', 'Paid Till', 'Review Link', 'Invoice Link', 'Phone', 'Email', 'State', 'Tools', 'Business', 'Signed Up', 'DC Reason', 'Notes', 'History', 'Created', 'Updated'] },
  skills: { name: 'Skill List', headers: ['Skill', 'Category', 'Active'] },
  ratings: { name: 'Skill Ratings', headers: ['Timestamp', 'Person ID', 'Person', 'Skill', 'Score', 'Manager', 'Note'] },
  training: { name: 'Trainings', headers: ['ID', 'Trainee ID', 'Trainee', 'Trainer ID', 'Trainer', 'Skills', 'Target', 'Start', 'Due', 'Status', 'Notes', 'Created', 'Updated'] },
  notes: { name: 'Work Notes', headers: ['ID', 'Person ID', 'Person', 'Date', 'Type', 'Note', 'Manager'] },
  settings: { name: 'Portal Settings', headers: ['Key', 'Value'] },
  managers: { name: 'Managers', headers: ['Name', 'Email', 'Added', 'Added by'] },
  noteReads: { name: 'Note Reads', headers: ['Email', 'Name', 'Read Until', 'Updated'] },
  teamNotes: { name: 'Team Notes', headers: ['ID', 'Date', 'Manager', 'Note', 'Pinned', 'Edited'] },
  forms: { name: 'Forms', headers: ['ID', 'Title', 'Description', 'Schema', 'Status', 'Audience', 'Due', 'Created', 'Created by', 'Launched', 'Updated'] },
  responses: { name: 'Form Responses', headers: ['ID', 'Form ID', 'Person ID', 'Person', 'Answers', 'Submitted', 'Updated'] },
  docs: { name: 'Documents', headers: ['ID', 'Title', 'Group', 'Audience', 'File ID', 'File name', 'Type', 'Size', 'Pages', 'Key', 'Order', 'Uploaded', 'Uploaded by'] },
  qbanks: { name: 'Question Banks', headers: ['ID', 'Name', 'Count', 'Added', 'Added by'] },
};

const STANDARD_SKILLS = [
  ['Email Management', 'Administrative'], ['Calendar & Scheduling', 'Administrative'], ['Data Entry & Accuracy', 'Administrative'], ['Records & File Management', 'Administrative'], ['Listing Management', 'Administrative'], ['CMA & Market Analysis', 'Administrative'], ['Weekly Reporting', 'Administrative'], ['Open House Coordination', 'Administrative'], ['Transcription', 'Administrative'],
  ['Microsoft Excel', 'Tools'], ['Google Workspace', 'Tools'], ['CRM Tools', 'Tools'], ['Real Estate CRMs (kvCORE, Follow Up Boss, Lofty, CINC, KW Command)', 'Tools'], ['CRM Automations & Drip Campaigns', 'Tools'], ['Project Management Tools', 'Tools'],
  ['Written Communication', 'Communication'], ['Verbal Communication', 'Communication'], ['Customer Service', 'Communication'],
  ['Internet Research', 'Research & Analysis'], ['Problem Solving', 'Research & Analysis'],
  ['Time Management', 'Professional'], ['Attention to Detail', 'Professional'],
  ['Social Media Management', 'Marketing & Social Media'], ['Content Calendar Planning', 'Marketing & Social Media'], ['Social Media Engagement & Community', 'Marketing & Social Media'], ['Paid Ads (Google & Meta)', 'Marketing & Social Media'], ['Audience Research & Retargeting', 'Marketing & Social Media'], ['SEO & Keyword Research', 'Marketing & Social Media'], ['Web Analytics & Reporting', 'Marketing & Social Media'], ['Google Business Profile', 'Marketing & Social Media'], ['Email Marketing & Newsletters', 'Marketing & Social Media'], ['Landing Pages & Lead Capture Forms', 'Marketing & Social Media'], ['Post Scheduling (Meta Business Suite)', 'Marketing & Social Media'], ['Online Reviews & Reputation', 'Marketing & Social Media'], ['Contests & Promotions', 'Marketing & Social Media'],
  ['Graphic Design (Canva / Photoshop / Illustrator)', 'Content Creation'], ['Brand Kits & Brand Consistency', 'Content Creation'], ['Video Editing', 'Content Creation'], ['Real Estate Content Writing', 'Content Creation'], ['Scripts & Podcasts', 'Content Creation'], ['Property Videos & Virtual Tours', 'Content Creation'],
  ['Lead Generation Strategy', 'Lead Generation'], ['Cold Calling', 'Lead Generation'], ['Lead Qualification & Nurturing', 'Lead Generation'], ['FSBO & Expired Listings', 'Lead Generation'], ['Distressed Property Prospecting', 'Lead Generation'], ['Prospect Research & Data Mining', 'Lead Generation'], ['SMS Campaigns', 'Lead Generation'], ['Direct Mail Campaigns', 'Lead Generation'], ['Referral & Partner Outreach', 'Lead Generation'],
  ['Contract-to-Close Coordination', 'Transaction Coordination'], ['Contract & Disclosure Prep', 'Transaction Coordination'], ['Transaction Software (Dotloop, SkySlope, DocuSign)', 'Transaction Coordination'], ['Deadline Tracking', 'Transaction Coordination'], ['Compliance & Fair Housing', 'Transaction Coordination'], ['Title, Escrow & Lender Coordination', 'Transaction Coordination'],
  ['Basic Bookkeeping', 'Finance'],
];

/* ============================== setup ============================== */

function setup() {
  Object.keys(TABS).forEach((k) => sheet_(k));
  const ss = ss_();

  // Skills: copy from the old v2 "Skills" tab if it exists, otherwise use the standard list.
  if (sheet_('skills').getLastRow() < 2) {
    let rows = [];
    const old = ss.getSheetByName('Skills');
    if (old && old.getLastRow() > 1) {
      rows = old.getRange(2, 1, old.getLastRow() - 1, 2).getValues().filter((r) => String(r[0]).trim()).map((r) => [String(r[0]).trim(), String(r[1] || 'Other').trim(), 'Y']);
    }
    if (!rows.length) rows = STANDARD_SKILLS.map((s) => [s[0], s[1], 'Y']);
    sheet_('skills').getRange(2, 1, rows.length, 3).setValues(rows);
  }

  // VA names: copy from the old portal tabs (v2 "People", v1 "VAs"), skipping placeholders and sample rows.
  if (sheet_('team').getLastRow() < 2) {
    const seen = {}, rows = [];
    const add = (name, role, active) => {
      const n = String(name || '').trim().replace(/\s+/g, ' ');
      const k = n.toLowerCase();
      if (!n || seen[k] || /^va \d{2}$/.test(k) || /^sample/.test(k)) return;
      seen[k] = 1;
      rows.push([id_('p'), n, role || 'VA', '', '', active === 'N' ? 'N' : 'Y']);
    };
    const people = ss.getSheetByName('People');
    if (people && people.getLastRow() > 1) {
      const v = people.getDataRange().getValues(), h = v.shift();
      const ix = (c) => h.indexOf(c);
      v.forEach((r) => { if (String(r[ix('Sample')] || '') !== 'Y') add(r[ix('Name')], 'VA', String(r[ix('Active')] || 'Y').toUpperCase().charAt(0)); });
    }
    const vas = ss.getSheetByName('VAs');
    if (vas && vas.getLastRow() > 1) vas.getRange(2, 1, vas.getLastRow() - 1, 1).getValues().forEach((r) => add(r[0]));
    if (rows.length) sheet_('team').getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  }

  migrateManagers_();
  const st = readSettings_();
  if (!st.teamName) setSetting_('teamName', 'Team Troy');
  if (!st.reassessDays) setSetting_('reassessDays', '45');
  if (!st.managers) setSetting_('managers', '');
  UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo', { muteHttpExceptions: true }); // asks for the sign-in check permission
  docsFolder_(); // asks for Drive permission and creates the private documents folder
  MailApp.getRemainingDailyQuota(); // asks for the send-email permission used by form invitations
  safeAlert_('Team Troy portal is set up. Now deploy it as a web app (see the notes at the top of Code.gs).');
}

// Copies the old name-only managers list into the Managers tab (emails are added later in Settings).
function migrateManagers_() {
  const sh = sheet_('managers');
  if (sh.getLastRow() > 1) return;
  const names = String(readSettings_().managers || '').split(/\s*[,;\n]\s*/).filter(String);
  const owner = ownerEmail_();
  if (names.length) sh.getRange(2, 1, names.length, 4).setValues(names.map((n) => [n, '', new Date().toISOString(), 'setup']));
  // Make sure the owner can always see themselves in the list.
  if (owner && !names.length) sh.appendRow(['Owner', owner, new Date().toISOString(), 'setup']);
}

function safeAlert_(msg) { try { SpreadsheetApp.getUi().alert(msg); } catch (e) { Logger.log(msg); } }

/* ============================== web app ============================== */

function doGet() {
  return json_({ ok: true, app: 'Team Troy Training Portal API', hint: 'Open the portal website to use it.' });
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'Bad request' }); }
  let me;
  try {
    if (req && req.action === 'login') { me = login_(req.idToken); return json_({ ok: true, session: newSession_(me.email, me.name), me: me }); }
    me = authorize_(req && req.session);
  } catch (err) { return json_({ ok: false, error: err.message, code: err.code || 'signin' }); }
  req.manager = me.name; // every change is recorded under the signed-in manager
  try {
    if (req.action === 'whoami') return json_({ ok: true, me: me });
    if (me.role === 'va') {
      // VAs can only read their own page. Nothing about other people is ever sent to them.
      if (req.action === 'getAll') return json_({ ok: true, data: getMine_(me), rev: rev_(), me: me });
      if (req.action === 'rev') return json_({ ok: true, rev: rev_() });
      if (req.action === 'getDoc') return json_({ ok: true, doc: getDoc_(req.id, me) });
      if (req.action === 'submitForm') {
        const lock = LockService.getScriptLock();
        lock.waitLock(20000);
        try { submitForm_(req.formId, req.answers, me); bumpRev_(me.name); } finally { lock.releaseLock(); }
        return json_({ ok: true, rev: rev_() });
      }
      return json_({ ok: false, error: "You don't have permission to do that.", code: 'forbidden' });
    }
    if (req.action === 'getAll') { ensureScale10_(); migrateManagers_(); const data = getAll_(); data.notesReadAt = notesReadAt_(me); return json_({ ok: true, data: data, rev: rev_(), me: me }); }
    if (req.action === 'markNotesRead') { setNotesRead_(me, req.at); return json_({ ok: true }); }
    if (req.action === 'rev') return json_({ ok: true, rev: rev_() });
    if (req.action === 'getDoc') return json_({ ok: true, doc: getDoc_(req.id, me) });
    if (req.action === 'getQuestionBanks') return json_({ ok: true, banks: getQuestionBanks_(), rev: rev_() });
    if (req.action === 'getQuestionBankData') { var qbd = getQuestionBankData_(req.id); if (!qbd) return json_({ ok: false, error: 'Question bank not found' }); return json_({ ok: true, questions: qbd }); }
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    let result = null;
    try {
      switch (req.action) {
        case 'saveForm': result = saveForm_(req.form || {}, me); break;
        case 'launchForm': result = launchForm_(req.id, req.audience || [], req.due, req.notify !== false, me); break;
        case 'remindForm': result = remindForm_(req.id, me); break;
        case 'setFormStatus': setFormStatus_(req.id, req.status); break;
        case 'saveClient': result = saveClient_(req.client || {}, me); break;
        case 'saveClients': result = (req.clients || []).map((c) => saveClient_(c, me)); break;
        case 'addClientNote': addClientNote_(req.id, req.text, me); break;
        case 'getSeatingPage': return json_({ ok: true, html: readSeatingHtml_(), store: readSeatingStore_(), rev: rev_() });
        case 'saveSeating': saveSeating_(req.key, req.value, me); break;
        case 'saveSeatingPage': saveSeatingHtml_(req.html, me); break;
        case 'deleteClient': deleteWhere_('clients', 'ID', req.id); break;
        case 'deleteForm': deleteWhere_('responses', 'Form ID', req.id); deleteWhere_('forms', 'ID', req.id); break;
        case 'savePerson': upsert_('team', 'ID', personRow_(req.person)); break;
        case 'saveRatings': (req.rows || []).forEach((r) => (r.manager = me.name)); if (req.note) req.note.manager = me.name; saveRatings_(req.rows || [], req.note); break;
        case 'deleteRatings': deleteRatings_(req.keys || []); break;
        case 'saveTraining': upsert_('training', 'ID', trainingRow_(req.training)); break;
        case 'deleteTraining': deleteWhere_('training', 'ID', req.id); break;
        case 'saveNote': if (req.note) req.note.manager = me.name; appendObj_('notes', noteRow_(req.note)); break;
        case 'deleteNote': deleteWhere_('notes', 'ID', req.id); break;
        case 'deletePerson': deletePerson_(req.id); break;
        case 'saveSkills': saveSkills_(req.skills || []); break;
        case 'saveSettings': saveSettings_(req.settings || {}); break;
        case 'saveManager': saveManager_(req.name, req.email, req.oldEmail, me); break;
        case 'removeManager': removeManager_(req.email, me, req.name); break;
        case 'saveTeamNote': upsert_('teamNotes', 'ID', teamNoteRow_(req.teamNote, me.name)); break;
        case 'deleteTeamNote': deleteWhere_('teamNotes', 'ID', req.id); break;
        case 'uploadDoc': uploadDoc_(req.doc || {}, me); break;
        case 'saveDoc': saveDoc_(req.doc || {}); break;
        case 'deleteDoc': deleteDoc_(req.id); break;
        case 'saveQuestionBank': result = saveQuestionBank_(req.bank || {}, me); break;
        case 'deleteQuestionBank': deleteQuestionBank_(req.id); break;
        default: return json_({ ok: false, error: 'Unknown action' });
      }
      bumpRev_(me.name);
    } finally { lock.releaseLock(); }
    return json_({ ok: true, rev: rev_(), result: result });
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

/* ============================== Google sign-in ============================== */

function authError_(msg, code) { const e = new Error(msg); e.code = code; return e; }
function normEmail_(e) { return String(e || '').trim().toLowerCase(); }
function ownerEmail_() { try { return normEmail_(Session.getEffectiveUser().getEmail()); } catch (e) { return ''; } }

// Who may use the portal: managers (Managers tab + the script owner) get everything;
// active VAs whose Gmail is on the VA Team tab get only their own page.
function managerFor_(email, googleName) {
  const row = readManagers_().find((m) => m.email === email);
  const owner = email === ownerEmail_();
  if (row || owner) return { email: email, name: row ? row.name : (googleName || email), owner: owner, role: 'manager' };
  const va = read_('team').find((p) => normEmail_(p.Email) === email && String(p.Active || 'Y').toUpperCase() !== 'N');
  if (va) return { email: email, name: va.Name, owner: false, role: 'va', personId: va.ID };
  throw authError_(email + " doesn't have access to this portal. Ask your manager to add this Gmail to your profile.", 'denied');
}

// 'login': checks Google's identity token (from the Team Troy Sign-in script) and the Managers list.
function login_(idToken) {
  if (!idToken) throw authError_('Please sign in with Google.', 'signin');
  const t = verifyIdToken_(String(idToken));
  return managerFor_(normEmail_(t.email), t.name);
}

// Every other request carries the portal's own signed session.
function authorize_(session) {
  const s = readSession_(session);
  if (!s) throw authError_('Please sign in with Google.', 'signin');
  return managerFor_(s.email, s.name);
}

// Sessions are "payload.signature", signed with a random secret kept in this script's properties
// (created automatically, never shared). Deleting the 'sessionSecret' property signs everyone out.
function sessionSecret_() {
  const p = PropertiesService.getScriptProperties();
  let k = p.getProperty('sessionSecret');
  if (!k) { k = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('sessionSecret', k); }
  return k;
}
function sign_(str) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(str, sessionSecret_())).replace(/=+$/, ''); }
function newSession_(email, name) {
  const body = Utilities.base64EncodeWebSafe(JSON.stringify({ e: email, n: name || '', x: Date.now() + SESSION_DAYS * 86400000 })).replace(/=+$/, '');
  return body + '.' + sign_(body);
}
function readSession_(tok) {
  const parts = String(tok || '').split('.');
  if (parts.length !== 2 || sign_(parts[0]) !== parts[1]) return null;
  let d;
  try { d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0] + '==='.slice((parts[0].length + 3) % 4))).getDataAsString()); } catch (e) { return null; }
  if (!d || !d.e || !(d.x > Date.now())) throw authError_('Your sign-in has expired. Please sign in again.', 'signin');
  return { email: normEmail_(d.e), name: d.n || '' };
}

function verifyIdToken_(token) {
  const cache = CacheService.getScriptCache();
  const key = 'tok_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)).slice(0, 40);
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw authError_('Your sign-in has expired. Please sign in again.', 'signin');
  const t = JSON.parse(res.getContentText());
  const now = Math.floor(Date.now() / 1000);
  if (t.aud !== LOGIN_AUDIENCE) throw authError_('Sign-in is not set up for this portal yet.', 'signin');
  if (t.iss !== 'accounts.google.com' && t.iss !== 'https://accounts.google.com') throw authError_('Invalid sign-in.', 'signin');
  if (String(t.email_verified) !== 'true') throw authError_('Your Google email is not verified.', 'denied');
  if (Number(t.exp) <= now) throw authError_('Your sign-in has expired. Please sign in again.', 'signin');
  const out = { email: t.email, name: t.name || '' };
  cache.put(key, JSON.stringify(out), Math.max(1, Math.min(600, Number(t.exp) - now - 30)));
  return out;
}

/* ============================== managers ============================== */

function readManagers_() {
  return read_('managers').map((m) => ({ name: String(m.Name || '').trim(), email: normEmail_(m.Email), added: m.Added, addedBy: m['Added by'] })).filter((m) => m.name || m.email);
}
// Adds a manager, or updates one: matched by their previous email, or by name when they have no email yet.
function saveManager_(name, email, oldEmail, me) {
  const n = String(name || '').trim(), em = normEmail_(email), old = normEmail_(oldEmail);
  if (!n) throw new Error('Name is required');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) throw new Error('Enter a valid Google email address');
  const sh = sheet_('managers'), last = sh.getLastRow();
  const vals = last > 1 ? sh.getRange(2, 1, last - 1, 2).getValues() : [];
  if (vals.some((r) => normEmail_(r[1]) === em && em !== old)) throw new Error(em + ' is already a manager');
  for (let i = 0; i < vals.length; i++) {
    const rowName = String(vals[i][0]).trim().toLowerCase(), rowEmail = normEmail_(vals[i][1]);
    if ((old && rowEmail === old) || (!old && !rowEmail && rowName === n.toLowerCase())) {
      sh.getRange(i + 2, 1, 1, 2).setValues([[n, em]]);
      return;
    }
  }
  if (vals.length >= 10) throw new Error('There are already 10 managers');
  sh.appendRow([n, em, new Date().toISOString(), me.name]);
}
function removeManager_(email, me, name) {
  const em = normEmail_(email);
  if (!em) { if (name) deleteWhere_('managers', 'Name', String(name).trim()); return; } // a row that never got an email
  if (em === me.email) throw new Error("You can't remove yourself");
  if (em === ownerEmail_()) throw new Error("The portal owner can't be removed");
  deleteWhere_('managers', 'Email', em);
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ============================== read ============================== */

function getAll_() {
  const team = read_('team'), byId = {};
  team.forEach((p) => (byId[p.ID] = p));
  return {
    people: team.map((p) => ({ id: p.ID, name: p.Name, role: p.Role || 'VA', account: p.Account, start: p.Start, active: String(p.Active || 'Y').toUpperCase() === 'N' ? 'N' : 'Y', email: normEmail_(p.Email), ae: p['AE ID'] || '' })),
    clients: readClients_(),
    seating: readSeatingStore_(),
    skills: read_('skills').map((s) => ({ name: s.Skill, category: s.Category || 'Other', active: String(s.Active || 'Y').toUpperCase() === 'N' ? 'N' : 'Y' })),
    ratings: read_('ratings').map((r) => ({ ts: r.Timestamp, personId: r['Person ID'], skill: r.Skill, score: Number(r.Score), manager: r.Manager, note: r.Note })),
    training: read_('training').map((t) => ({ id: t.ID, traineeId: t['Trainee ID'], trainerId: t['Trainer ID'], skills: String(t.Skills || '').split(/\s*;\s*/).filter(String), target: Number(t.Target) || 8, start: t.Start, due: t.Due, status: t.Status || 'Planned', notes: t.Notes, created: t.Created, updated: t.Updated })),
    notes: read_('notes').map((n) => ({ id: n.ID, personId: n['Person ID'], ts: n.Date, type: n.Type || 'Note', text: n.Note, manager: n.Manager })),
    teamNotes: read_('teamNotes').map((n) => ({ id: n.ID, ts: n.Date, manager: n.Manager, text: n.Note, pinned: String(n.Pinned || '').toUpperCase() === 'Y', edited: n.Edited })),
    docs: listDocs_('manager'),
    questionBanks: getQuestionBanks_(),
    forms: readForms_(),
    responses: readResponses_(),
    managerList: readManagers_().map((m) => ({ name: m.name, email: m.email, owner: !!m.email && m.email === ownerEmail_() })),
    settings: (function () { const s = readSettings_(); return { teamName: s.teamName || 'Team Troy', reassessDays: Number(s.reassessDays) || 45, managers: readManagers_().map((m) => m.name) }; })(),
  };
}

// A VA's own page: their profile, and the trainings they are part of (as trainee or as trainer).
// No ratings, targets, notes, other VAs or manager data.
function getMine_(me) {
  const team = read_('team'), byId = {};
  team.forEach((p) => (byId[p.ID] = p));
  const self = byId[me.personId] || {};
  const nameOf = (id) => (byId[id] ? byId[id].Name : '');
  const roleOf = (id) => (byId[id] ? byId[id].Role || 'VA' : '');
  const active = (id) => byId[id] && String(byId[id].Active || 'Y').toUpperCase() !== 'N';
  const mine = read_('training').filter((t) => (t['Trainee ID'] === me.personId || t['Trainer ID'] === me.personId) && active(t['Trainee ID']) && active(t['Trainer ID']));
  return {
    va: true,
    profile: { id: self.ID, name: self.Name, role: self.Role || 'VA', account: self.Account || '', start: self.Start || '' },
    training: mine.map((t) => {
      const asTrainee = t['Trainee ID'] === me.personId, other = asTrainee ? t['Trainer ID'] : t['Trainee ID'];
      return { id: t.ID, as: asTrainee ? 'trainee' : 'trainer', with: nameOf(other), withRole: roleOf(other), skills: String(t.Skills || '').split(/\s*;\s*/).filter(String), start: t.Start, due: t.Due, status: t.Status || 'Planned' };
    }),
    docs: listDocs_('va'),
    forms: myForms_(me),
    settings: { teamName: readSettings_().teamName || 'Team Troy' },
  };
}

/* ============================== write ============================== */

function nameOf_(id) { const p = read_('team').find((r) => r.ID === id); return p ? p.Name : ''; }

function personRow_(p) {
  if (!p || !String(p.name || '').trim()) throw new Error('Name is required');
  // Missing email field (e.g. an older portal tab) keeps the saved Gmail instead of clearing it.
  const old = p.email === undefined && p.id ? read_('team').find((r) => r.ID === p.id) : null;
  const email = old ? normEmail_(old.Email) : normEmail_(p.email);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid Gmail address');
  if (email && read_('team').some((r) => normEmail_(r.Email) === email && r.ID !== p.id)) throw new Error(email + ' is already used by another VA');
  return { ID: p.id || id_('p'), Name: String(p.name).trim(), Role: p.role || 'VA', Account: p.account || '', Start: p.start || '', Active: p.active === 'N' ? 'N' : 'Y', Email: email, 'AE ID': p.ae !== undefined ? p.ae : (p.id && (read_('team').find((r) => r.ID === p.id) || {})['AE ID']) || '' };
}

function saveRatings_(rows, note) {
  const team = {}; read_('team').forEach((p) => (team[p.ID] = p.Name));
  const out = rows.filter((r) => team[r.personId] && Number(r.score) >= 1 && Number(r.score) <= 10)
    .map((r) => [r.ts || new Date().toISOString(), r.personId, team[r.personId], r.skill, Number(r.score), r.manager || '', r.note || '']);
  if (!out.length) return;
  const sh = sheet_('ratings');
  sh.getRange(sh.getLastRow() + 1, 1, out.length, out[0].length).setValues(out);
  if (note && note.text) appendObj_('notes', noteRow_(note));
}

// Removes specific rating rows, matched on timestamp + person + skill.
function deleteRatings_(keys) {
  if (!keys.length) return;
  const want = {}; keys.forEach((k) => (want[[k.ts, k.personId, k.skill].join('|')] = 1));
  const sh = sheet_('ratings'), last = sh.getLastRow(), w = TABS.ratings.headers.length;
  if (last < 2) return;
  const rows = sh.getRange(2, 1, last - 1, w).getValues();
  const norm = (c) => (c instanceof Date ? c.toISOString() : String(c));
  const keep = rows.filter((r) => !want[[norm(r[0]), norm(r[1]), norm(r[3])].join('|')]);
  if (keep.length === rows.length) return;
  sh.getRange(2, 1, last - 1, w).clearContent();
  if (keep.length) sh.getRange(2, 1, keep.length, w).setValues(keep.map((r) => r.map(norm)));
}

function trainingRow_(t) {
  if (!t || !t.traineeId || !t.trainerId) throw new Error('Trainee and trainer are required');
  if (t.traineeId === t.trainerId) throw new Error('A VA cannot train themselves');
  const now = new Date().toISOString();
  return {
    ID: t.id || id_('t'), 'Trainee ID': t.traineeId, Trainee: nameOf_(t.traineeId), 'Trainer ID': t.trainerId, Trainer: nameOf_(t.trainerId),
    Skills: (t.skills || []).join('; '), Target: Number(t.target) || 8, Start: t.start || '', Due: t.due || '', Status: t.status || 'Planned',
    Notes: t.notes || '', Created: t.created || now, Updated: now,
  };
}

function noteRow_(n) {
  if (!n || !String(n.text || '').trim()) throw new Error('Note text is required');
  return { ID: n.id || id_('n'), 'Person ID': n.personId, Person: nameOf_(n.personId), Date: n.ts || new Date().toISOString(), Type: n.type || 'Note', Note: String(n.text).trim(), Manager: n.manager || '' };
}

function deletePerson_(id) {
  if (!id) throw new Error('Missing VA');
  deleteWhere_('team', 'ID', id);
  deleteWhere_('ratings', 'Person ID', id);
  deleteWhere_('notes', 'Person ID', id);
  deleteWhere_('training', 'Trainee ID', id);
  deleteWhere_('training', 'Trainer ID', id);
}

// Merge, never replace: each skill sent is added or updated by name, so two managers
// editing skills at the same time can't wipe out each other's changes.
function saveSkills_(skills) {
  const sh = sheet_('skills'), last = sh.getLastRow();
  const rows = last > 1 ? sh.getRange(2, 1, last - 1, 3).getValues().filter((r) => String(r[0]).trim()) : [];
  const at = {}; rows.forEach((r, i) => (at[String(r[0]).trim().toLowerCase()] = i));
  skills.filter((s) => String(s.name || '').trim()).forEach((s) => {
    const r = [String(s.name).trim(), String(s.category || 'Other').trim(), s.active === 'N' ? 'N' : 'Y'];
    const k = r[0].toLowerCase();
    if (k in at) rows[at[k]] = r; else { at[k] = rows.length; rows.push(r); }
  });
  if (last > 1) sh.getRange(2, 1, last - 1, 3).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, 3).setValues(rows);
}

function teamNoteRow_(n, manager) {
  if (!n || !String(n.text || '').trim()) throw new Error('Note text is required');
  const old = n.id ? read_('teamNotes').find((r) => r.ID === n.id) : null;
  return {
    ID: n.id || id_('m'), Date: old ? old.Date : (n.ts || new Date().toISOString()), Manager: old ? old.Manager : (n.manager || manager || ''),
    Note: String(n.text).trim(), Pinned: n.pinned ? 'Y' : '', Edited: old && String(old.Note) !== String(n.text).trim() ? new Date().toISOString() : (old ? old.Edited : ''),
  };
}

/* ============================== 1–10 scale switch ============================== */
// Ratings are out of 10. The first time the new version loads, ratings made on the old 1–5 scale
// are moved to a "Skill Ratings (old 1-5)" tab (kept, not deleted) so everyone starts fresh,
// and training targets set on the old scale are doubled. Runs once.
const OLD_RATINGS_TAB = 'Skill Ratings (old 1-5)';
function ensureScale10_() {
  if (String(readSettings_().scale || '') === '10') return;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (String(readSettings_().scale || '') === '10') return;
    const ss = ss_(), sh = sheet_('ratings'), last = sh.getLastRow(), w = TABS.ratings.headers.length;
    if (last > 1) {
      let arch = ss.getSheetByName(OLD_RATINGS_TAB);
      if (!arch) {
        arch = ss.insertSheet(OLD_RATINGS_TAB);
        arch.getRange(1, 1, 1, w).setValues([TABS.ratings.headers.map((h) => (h === 'Score' ? 'Score (out of 5)' : h))]).setFontWeight('bold').setBackground('#14213D').setFontColor('#F3E2C0');
        arch.setFrozenRows(1);
      }
      const vals = sh.getRange(2, 1, last - 1, w).getValues();
      arch.getRange(arch.getLastRow() + 1, 1, vals.length, w).setNumberFormat('@').setValues(vals.map((r) => r.map((c) => (c instanceof Date ? c.toISOString() : String(c)))));
      sh.getRange(2, 1, last - 1, w).clearContent();
    }
    const tr = sheet_('training'), tl = tr.getLastRow();
    if (tl > 1) {
      const rg = tr.getRange(2, TABS.training.headers.indexOf('Target') + 1, tl - 1, 1);
      rg.setValues(rg.getValues().map(([v]) => [Number(v) >= 1 && Number(v) <= 5 ? String(Number(v) * 2) : v]));
    }
    setSetting_('scale', '10');
    bumpRev_('');
  } finally { lock.releaseLock(); }
}

/* ============================== guidebooks & documents ============================== */
// Files live in a private Drive folder owned by this script's account and are never shared.
// Signed-in people get them only through getDoc, which checks who is asking.
// Audience: 'all' = managers and VAs, 'managers' = managers (and AEs) only.

const MAX_DOC_BYTES = 15 * 1024 * 1024;

function docsFolder_() {
  const id = readSettings_().docsFolderId;
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  const folder = DriveApp.createFolder('Team Troy Guidebooks (portal, private)');
  folder.setDescription('Files for the Team Troy Training Portal. Not shared: the portal serves them to signed-in managers and VAs only. Manage them from the portal\'s Guidebooks page.');
  setSetting_('docsFolderId', folder.getId());
  return folder;
}

function listDocs_(role) {
  return read_('docs')
    .filter((d) => role === 'manager' || String(d.Audience || 'all') === 'all')
    .map((d) => ({ id: d.ID, title: d.Title, group: d.Group || 'Other', audience: d.Audience || 'all', name: d['File name'], type: d.Type, size: Number(d.Size) || 0, pages: Number(d.Pages) || 0, key: d.Key || '', order: Number(d.Order) || 0, uploaded: d.Uploaded }))
    .sort((a, b) => a.order - b.order || String(a.title).localeCompare(String(b.title)));
}

function getDoc_(id, me) {
  const d = read_('docs').find((r) => r.ID === id);
  if (!d) throw new Error('That document no longer exists.');
  if (me.role !== 'manager' && String(d.Audience || 'all') !== 'all') throw new Error("You don't have permission to open that document.");
  const blob = DriveApp.getFileById(d['File ID']).getBlob();
  return { id: d.ID, title: d.Title, name: d['File name'] || blob.getName(), type: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
}

function uploadDoc_(d, me) {
  const title = String(d.title || '').trim();
  if (!title) throw new Error('Title is required');
  if (!d.data) throw new Error('Choose a file to upload');
  const bytes = Utilities.base64Decode(String(d.data));
  if (bytes.length > MAX_DOC_BYTES) throw new Error('That file is too large (15 MB maximum)');
  const name = String(d.name || title).replace(/[\\/:*?"<>|]+/g, '-').slice(0, 150);
  const file = docsFolder_().createFile(Utilities.newBlob(bytes, String(d.type || 'application/pdf'), name));
  const now = new Date().toISOString();
  const existing = d.replaceId ? read_('docs').find((r) => r.ID === d.replaceId) : null;
  if (existing) {
    try { DriveApp.getFileById(existing['File ID']).setTrashed(true); } catch (e) {} // old version goes to Drive trash (recoverable)
    upsert_('docs', 'ID', Object.assign({}, existing, { Title: title, Group: d.group || existing.Group, Audience: d.audience || existing.Audience, 'File ID': file.getId(), 'File name': name, Type: file.getMimeType(), Size: bytes.length, Pages: Number(d.pages) || '', Uploaded: now, 'Uploaded by': me.name }));
    return;
  }
  const order = read_('docs').reduce((m, r) => Math.max(m, Number(r.Order) || 0), 0) + 1;
  upsert_('docs', 'ID', { ID: d.id || id_('d'), Title: title, Group: String(d.group || 'Other').trim(), Audience: d.audience === 'managers' ? 'managers' : 'all', 'File ID': file.getId(), 'File name': name, Type: file.getMimeType(), Size: bytes.length, Pages: Number(d.pages) || '', Key: String(d.key || ''), Order: Number(d.order) || order, Uploaded: now, 'Uploaded by': me.name });
}

function saveDoc_(d) {
  const row = read_('docs').find((r) => r.ID === d.id);
  if (!row) throw new Error('That document no longer exists.');
  upsert_('docs', 'ID', Object.assign({}, row, {
    Title: String(d.title || row.Title).trim(), Group: String(d.group || row.Group).trim(), Audience: d.audience === 'managers' ? 'managers' : 'all',
    Key: d.key != null ? String(d.key) : row.Key, Order: d.order != null ? Number(d.order) : row.Order,
  }));
}

function deleteDoc_(id) {
  const row = read_('docs').find((r) => r.ID === id);
  if (!row) return;
  try { DriveApp.getFileById(row['File ID']).setTrashed(true); } catch (e) {} // Drive trash keeps it for 30 days
  deleteWhere_('docs', 'ID', id);
}

/* ============================== forms ============================== */
// Managers build a form, launch it to chosen VAs (who get an email), and see every response.
// A VA can only open and answer forms they were sent, and only while the form is open.
// Schema: { sections: [{ id, title, repeat, itemLabel, questions: [{ id, type, label, required, options, help }] }] }
// Answers: { questionId: value, repeatingSectionId: [ { questionId: value }, ... ] }

const PORTAL_URL = 'https://eric-renolds.github.io/team-troy-training/';
const parseJson_ = (v, d) => { try { return v ? JSON.parse(v) : d; } catch (e) { return d; } };

function readForms_() {
  return read_('forms').map((f) => ({
    id: f.ID, title: f.Title, description: f.Description || '', schema: parseJson_(f.Schema, { sections: [] }), status: f.Status || 'draft',
    audience: parseJson_(f.Audience, []), due: f.Due || '', created: f.Created, createdBy: f['Created by'], launched: f.Launched || '', updated: f.Updated,
  }));
}
function readResponses_(formId, personId) {
  return read_('responses')
    .filter((r) => (!formId || r['Form ID'] === formId) && (!personId || r['Person ID'] === personId))
    .map((r) => ({ id: r.ID, formId: r['Form ID'], personId: r['Person ID'], person: r.Person, answers: parseJson_(r.Answers, {}), submitted: r.Submitted, updated: r.Updated }));
}
function formRowObj_(f) {
  return { ID: f.id, Title: f.title, Description: f.description || '', Schema: JSON.stringify(f.schema || { sections: [] }), Status: f.status || 'draft', Audience: JSON.stringify(f.audience || []), Due: f.due || '', Created: f.created || '', 'Created by': f.createdBy || '', Launched: f.launched || '', Updated: new Date().toISOString() };
}

function saveForm_(f, me) {
  const title = String(f.title || '').trim();
  if (!title) throw new Error('Give the form a title');
  const schema = f.schema && Array.isArray(f.schema.sections) ? f.schema : { sections: [] };
  if (!schema.sections.some((s) => (s.questions || []).length)) throw new Error('Add at least one question');
  const existing = f.id ? readForms_().find((x) => x.id === f.id) : null;
  const rec = Object.assign({}, existing || { id: id_('f'), status: 'draft', audience: [], created: new Date().toISOString(), createdBy: me.name }, { title: title, description: String(f.description || ''), schema: schema });
  if (f.due != null) rec.due = f.due;
  upsert_('forms', 'ID', formRowObj_(rec));
  return { id: rec.id };
}

// Opens the form for the chosen VAs. People added on a later launch are emailed; earlier ones are not emailed again.
function launchForm_(id, audience, due, notify, me) {
  const f = readForms_().find((x) => x.id === id);
  if (!f) throw new Error('That form no longer exists.');
  const team = read_('team');
  const valid = audience.filter((pid) => team.some((p) => p.ID === pid && normEmail_(p.Email) && String(p.Active || 'Y').toUpperCase() !== 'N'));
  if (!valid.length) throw new Error('Choose at least one VA who has a Gmail on their profile');
  const added = valid.filter((pid) => f.audience.indexOf(pid) < 0);
  f.audience = f.audience.concat(added);
  if (due != null) f.due = due;
  f.status = 'open';
  if (!f.launched) f.launched = new Date().toISOString();
  upsert_('forms', 'ID', formRowObj_(f));
  return notify ? emailPeople_(f, added, 'invite', me) : { sent: 0, failed: [] };
}

function remindForm_(id, me) {
  const f = readForms_().find((x) => x.id === id);
  if (!f) throw new Error('That form no longer exists.');
  if (f.status !== 'open') throw new Error('Reopen the form before sending reminders');
  const done = readResponses_(id).map((r) => r.personId);
  return emailPeople_(f, f.audience.filter((pid) => done.indexOf(pid) < 0), 'reminder', me);
}

function setFormStatus_(id, status) {
  const f = readForms_().find((x) => x.id === id);
  if (!f) throw new Error('That form no longer exists.');
  if (['open', 'closed', 'draft'].indexOf(status) < 0) throw new Error('Unknown status');
  f.status = status;
  upsert_('forms', 'ID', formRowObj_(f));
}

function emailPeople_(f, ids, kind, me) {
  const team = {}; read_('team').forEach((p) => (team[p.ID] = p));
  const link = PORTAL_URL + '#/forms/' + f.id;
  const due = f.due ? Utilities.formatDate(new Date(f.due + 'T12:00:00'), 'UTC', 'EEEE d MMMM') : '';
  const out = { sent: 0, failed: [] };
  ids.forEach((pid) => {
    const p = team[pid], email = p && normEmail_(p.Email);
    if (!email) { out.failed.push((p && p.Name) || pid); return; }
    const first = String(p.Name || '').split(' ')[0];
    const subject = (kind === 'reminder' ? 'Reminder: ' : '') + 'Please fill in: ' + f.title + (due ? ' (due ' + due + ')' : '');
    const html = '<div style="font-family:Arial,sans-serif;font-size:15px;color:#14213D;line-height:1.5">' +
      '<p>Hi ' + escHtml_(first) + ',</p>' +
      '<p>' + (kind === 'reminder' ? 'This is a reminder to fill in' : escHtml_(me.name) + ' has asked you to fill in') + ' <b>' + escHtml_(f.title) + '</b> on the Team Troy Training Portal' + (due ? ' by <b>' + due + '</b>' : '') + '.</p>' +
      (f.description ? '<p style="color:#46506A">' + escHtml_(f.description).replace(/\n/g, '<br>') + '</p>' : '') +
      '<p><a href="' + link + '" style="display:inline-block;background:#14213D;color:#fff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:bold">Open the form</a></p>' +
      '<p style="color:#646B7C;font-size:13px">Sign in with this Gmail (' + escHtml_(email) + ') when asked. Your name is filled in for you, and you can update your answers until the form closes.</p></div>';
    try { MailApp.sendEmail({ to: email, subject: subject, htmlBody: html, name: 'Team Troy Training Portal' }); out.sent++; }
    catch (e) { out.failed.push(p.Name + ' (' + e.message + ')'); }
  });
  return out;
}
function escHtml_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

// The forms a VA was sent (never drafts), with their own answers only.
function myForms_(me) {
  const mine = readResponses_(null, me.personId);
  return readForms_().filter((f) => f.status !== 'draft' && f.audience.indexOf(me.personId) >= 0).map((f) => {
    const r = mine.find((x) => x.formId === f.id);
    return { id: f.id, title: f.title, description: f.description, schema: f.schema, status: f.status, due: f.due, response: r ? { answers: r.answers, submitted: r.submitted, updated: r.updated } : null };
  });
}

function submitForm_(formId, answers, me) {
  const f = readForms_().find((x) => x.id === formId);
  if (!f || f.status === 'draft' || f.audience.indexOf(me.personId) < 0) throw new Error("This form wasn't sent to you.");
  if (f.status !== 'open') throw new Error('This form is closed. Ask your manager to reopen it.');
  const clean = cleanAnswers_(f.schema, answers || {});
  const now = new Date().toISOString();
  const old = read_('responses').find((r) => r['Form ID'] === formId && r['Person ID'] === me.personId);
  upsert_('responses', 'ID', { ID: old ? old.ID : id_('r'), 'Form ID': formId, 'Person ID': me.personId, Person: me.name, Answers: JSON.stringify(clean), Submitted: old ? old.Submitted : now, Updated: now });
}

// Keeps only answers to questions on the form, trims text, and checks required ones.
function cleanAnswers_(schema, a) {
  const one = (q, v) => {
    if (q.type === 'checkboxes') { v = Array.isArray(v) ? v.map(String).filter((x) => (q.options || []).indexOf(x) >= 0) : []; if (q.required && !v.length) throw new Error('Please answer: ' + q.label); return v; }
    v = String(v == null ? '' : v).trim().slice(0, 5000);
    if (q.required && !v) throw new Error('Please answer: ' + q.label);
    if (v && q.type === 'select' && (q.options || []).indexOf(v) < 0) throw new Error('Choose an option for: ' + q.label);
    if (v && q.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new Error('Enter a valid email for: ' + q.label);
    return v;
  };
  const out = {};
  (schema.sections || []).forEach((s) => {
    if (s.repeat) {
      const items = Array.isArray(a[s.id]) ? a[s.id].slice(0, 50) : [];
      if (!items.length) throw new Error('Add at least one ' + (s.itemLabel || 'entry') + ' in: ' + (s.title || 'the form'));
      out[s.id] = items.map((it) => { const o = {}; (s.questions || []).forEach((q) => (o[q.id] = one(q, (it || {})[q.id]))); return o; });
    } else (s.questions || []).forEach((q) => (out[q.id] = one(q, a[q.id])));
  });
  return out;
}

/* ============================== live sync ============================== */
// Every change bumps a revision number. Open portals poll it cheaply and reload when it changes.
function rev_() { const p = PropertiesService.getScriptProperties(); return { n: Number(p.getProperty('rev') || 0), by: p.getProperty('revBy') || '' }; }
function bumpRev_(by) { const p = PropertiesService.getScriptProperties(); p.setProperties({ rev: String(Number(p.getProperty('rev') || 0) + 1), revBy: String(by || '') }); }

function saveSettings_(s) {
  if (s.teamName != null) setSetting_('teamName', String(s.teamName));
  if (s.reassessDays != null) setSetting_('reassessDays', String(Number(s.reassessDays) || 45));
}

/* ============================== sheet helpers ============================== */

const headersChecked_ = {};
function sheet_(key) {
  const t = TABS[key], ss = ss_();
  let sh = ss.getSheetByName(t.name);
  if (sh && !headersChecked_[key]) {
    // Older tabs may be missing newer columns (e.g. Email on VA Team): add them at the end.
    headersChecked_[key] = true;
    const width = Math.max(1, sh.getLastColumn());
    const have = sh.getRange(1, 1, 1, width).getValues()[0].map(String);
    const missing = t.headers.filter((h) => have.indexOf(h) < 0);
    if (missing.length) {
      sh.getRange(1, width + 1, 1, missing.length).setValues([missing]).setFontWeight('bold').setBackground('#14213D').setFontColor('#F3E2C0');
      sh.getRange(1, width + 1, sh.getMaxRows(), missing.length).setNumberFormat('@');
    }
  }
  if (!sh) {
    sh = ss.insertSheet(t.name);
    sh.getRange(1, 1, 1, t.headers.length).setValues([t.headers]).setFontWeight('bold').setBackground('#14213D').setFontColor('#F3E2C0');
    sh.setFrozenRows(1);
    sh.getRange(1, 1, sh.getMaxRows(), t.headers.length).setNumberFormat('@'); // keep dates as plain text
  }
  return sh;
}

function read_(key) {
  const sh = sheet_(key);
  if (sh.getLastRow() < 2) return [];
  const v = sh.getDataRange().getValues(), h = v.shift().map(String);
  return v.filter((r) => r.some((c) => c !== '')).map((r) => {
    const o = {};
    h.forEach((k, i) => { const c = r[i]; o[k] = c instanceof Date ? c.toISOString() : c === '' || c == null ? '' : typeof c === 'number' ? c : String(c); });
    return o;
  });
}

function appendObj_(key, obj) {
  const sh = sheet_(key), h = TABS[key].headers;
  sh.appendRow(h.map((k) => (obj[k] == null ? '' : obj[k])));
}

function upsert_(key, idCol, obj) {
  const sh = sheet_(key), h = TABS[key].headers, col = h.indexOf(idCol);
  const row = h.map((k) => (obj[k] == null ? '' : obj[k]));
  const last = sh.getLastRow();
  if (last > 1) {
    const ids = sh.getRange(2, col + 1, last - 1, 1).getValues().map((r) => String(r[0]));
    const i = ids.indexOf(String(obj[idCol]));
    if (i >= 0) { sh.getRange(i + 2, 1, 1, h.length).setValues([row]); return; }
  }
  sh.appendRow(row);
}

function deleteWhere_(key, idCol, id) {
  const sh = sheet_(key), col = TABS[key].headers.indexOf(idCol), last = sh.getLastRow();
  if (last < 2) return;
  const ids = sh.getRange(2, col + 1, last - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === String(id)) sh.deleteRow(i + 2);
}

function readSettings_() {
  const o = {};
  read_('settings').forEach((r) => { o[r.Key] = r.Value; });
  return o;
}

function setSetting_(k, v) {
  const sh = sheet_('settings'), last = sh.getLastRow();
  if (last > 1) {
    const keys = sh.getRange(2, 1, last - 1, 1).getValues().map((r) => String(r[0]));
    const i = keys.indexOf(k);
    if (i >= 0) { sh.getRange(i + 2, 2).setValue(v); return; }
  }
  sh.appendRow([k, v]);
}

function id_(prefix) { return prefix + Utilities.getUuid().replace(/-/g, '').slice(0, 10); }

/* ============================== clients ============================== */
// Managers and AEs only: VAs never receive any of this (getMine_ doesn't include it).
// saveClient_ takes only the fields that changed, merges them, and logs status/shift/payment/VA changes.
const CLIENT_FIELDS = { vaId: 'VA ID', client: 'Client', span: 'Span', shift: 'Shift', status: 'Status', pay: 'Payment', amount: 'Amount', inv: 'Invoice Date', paidTill: 'Paid Till', review: 'Review Link', invoice: 'Invoice Link', phone: 'Phone', email: 'Email', state: 'State', tools: 'Tools', business: 'Business', signup: 'Signed Up', dcReason: 'DC Reason' };
const CLIENT_TRACKED = { vaId: 'VA', span: 'Span', shift: 'Shift', status: 'Status', pay: 'Payment' };

function clientObj_(r) {
  const o = { id: r.ID, notes: parseJson_(r.Notes, []), history: parseJson_(r.History, []), created: r.Created, updated: r.Updated };
  Object.keys(CLIENT_FIELDS).forEach((k) => (o[k] = r[CLIENT_FIELDS[k]] == null ? '' : String(r[CLIENT_FIELDS[k]])));
  // Values Sheets turned into dates before the tab was forced to plain text: turn them back into text.
  const tz = Session.getScriptTimeZone(), iso = /^\d{4}-\d\d-\d\dT\d\d:\d\d/;
  if (iso.test(o.inv)) o.inv = Utilities.formatDate(new Date(o.inv), tz, 'yyyy-MM-dd');
  if (iso.test(o.signup)) o.signup = Utilities.formatDate(new Date(o.signup), tz, 'yyyy-MM');
  if (iso.test(o.paidTill)) { const d = new Date(o.paidTill); o.paidTill = Utilities.formatDate(d, tz, Utilities.formatDate(d, tz, 'd') === '1' ? 'MMMM yyyy' : 'd MMMM'); }
  return o;
}
function readClients_() { return read_('clients').map(clientObj_); }
function clientRow_(c) {
  const row = { ID: c.id, Notes: JSON.stringify((c.notes || []).slice(0, 200)), History: JSON.stringify((c.history || []).slice(0, 200)), Created: c.created || new Date().toISOString(), Updated: new Date().toISOString() };
  Object.keys(CLIENT_FIELDS).forEach((k) => (row[CLIENT_FIELDS[k]] = c[k] == null ? '' : String(c[k]).slice(0, 5000)));
  return row;
}
function saveClient_(patch, me) {
  const old = patch.id ? readClients_().find((x) => x.id === patch.id) : null;
  const team = {}; read_('team').forEach((p) => (team[p.ID] = p.Name));
  const c = Object.assign({}, old || { id: patch.id || id_('c'), notes: [], history: [] });
  const now = new Date().toISOString(), log = [];
  Object.keys(CLIENT_FIELDS).forEach((k) => {
    if (patch[k] === undefined) return;
    const v = String(patch[k] == null ? '' : patch[k]).trim();
    if (old && CLIENT_TRACKED[k] && String(old[k] || '') !== v) {
      const show = (x) => (k === 'vaId' ? team[x] || x : x) || '—';
      log.push({ t: CLIENT_TRACKED[k] + ' changed from ' + show(old[k]) + ' to ' + show(v), by: me.name, at: now });
    }
    c[k] = v;
  });
  if (!c.vaId || !team[c.vaId]) throw new Error('Choose a VA for this client');
  if (!old) {
    c.history = [{ t: patch.importNote || 'Client added', by: me.name, at: now }];
    if (patch.note) c.notes = [{ t: String(patch.note), by: me.name, at: now }];
  } else c.history = log.concat(c.history || []);
  writeClient_(c);
  return { id: c.id };
}
// Plain-text format first, so Sheets never turns "May 2027" or an invoice date into a date value.
function writeClient_(c) {
  const sh = sheet_('clients');
  sh.getRange(1, 1, sh.getMaxRows(), TABS.clients.headers.length).setNumberFormat('@');
  upsert_('clients', 'ID', clientRow_(c));
}
function addClientNote_(id, text, me) {
  const c = readClients_().find((x) => x.id === id);
  if (!c) throw new Error('That client no longer exists');
  text = String(text || '').trim();
  if (!text) throw new Error('Write a note first');
  c.notes = [{ t: text.slice(0, 2000), by: me.name, at: new Date().toISOString() }].concat(c.notes || []);
  writeClient_(c);
}

/* ============================== seating plan ============================== */
// Managers and AEs only. The seating page (an HTML file) is kept in the private sheet, split into
// chunks because one cell holds at most 50,000 characters. The page's own saves (seat names, roles,
// plan drafts and published plans) are stored as key/value rows next to it. VAs never get any of this.
const SEAT_CHUNK = 40000;
function readSeatingRows_() { return read_('seating'); }
function readSeatingHtml_() {
  return readSeatingRows_().filter((r) => /^html#\d+$/.test(r.Key))
    .sort((a, b) => Number(a.Key.split('#')[1]) - Number(b.Key.split('#')[1])).map((r) => String(r.Value)).join('');
}
function readSeatingStore_() {
  const o = {};
  readSeatingRows_().forEach((r) => { if (!/^html#/.test(r.Key)) o[r.Key] = parseJson_(r.Value, null); });
  return o;
}
function seatingSheet_() {
  const sh = sheet_('seating');
  sh.getRange(1, 1, sh.getMaxRows(), TABS.seating.headers.length).setNumberFormat('@');
  return sh;
}
function saveSeating_(key, value, me) {
  key = String(key || '');
  if (!/^[\w./-]{1,120}$/.test(key) || /^html#/.test(key)) throw new Error('Bad seating key');
  const json = JSON.stringify(value == null ? null : value);
  if (json.length > SEAT_CHUNK) throw new Error('That seating plan is too big to save');
  seatingSheet_();
  upsert_('seating', 'Key', { Key: key, Value: json, Updated: new Date().toISOString(), By: me.name });
}
function saveSeatingHtml_(html, me) {
  html = String(html || '');
  if (!/<html[\s>]/i.test(html) || html.length > 2000000) throw new Error('Choose the seating .html file');
  seatingSheet_();
  const sh = sheet_('seating'), last = sh.getLastRow();
  if (last > 1) { const keys = sh.getRange(2, 1, last - 1, 1).getValues(); for (let i = keys.length - 1; i >= 0; i--) if (/^html#/.test(String(keys[i][0]))) sh.deleteRow(i + 2); }
  const now = new Date().toISOString(), rows = [];
  for (let i = 0; i * SEAT_CHUNK < html.length; i++) rows.push(['html#' + i, html.slice(i * SEAT_CHUNK, (i + 1) * SEAT_CHUNK), now, me.name]);
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, 4).setValues(rows);
}

/* ============================== new-note popups ============================== */
// Each manager/AE has a "read until" time. Team notes by someone else posted after it pop up when
// they open the portal. The first time someone is seen, everything already posted counts as read.
function notesReadAt_(me) {
  const key = normEmail_(me.email) || me.name;
  const row = read_('noteReads').find((r) => (normEmail_(r.Email) || r.Name) === key);
  if (row && row['Read Until']) return String(row['Read Until']);
  const now = new Date().toISOString();
  setNotesRead_(me, now);
  return now;
}
function setNotesRead_(me, at) {
  const t = new Date(at || Date.now());
  if (isNaN(t)) throw new Error('Bad time');
  const key = normEmail_(me.email) || me.name, lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_('noteReads'), last = sh.getLastRow();
    sh.getRange(1, 1, sh.getMaxRows(), 4).setNumberFormat('@');
    const row = [key, me.name, t.toISOString(), new Date().toISOString()];
    if (last > 1) {
      const keys = sh.getRange(2, 1, last - 1, 1).getValues().map((r) => String(r[0]));
      const i = keys.indexOf(key);
      if (i >= 0) {
        const cur = new Date(sh.getRange(i + 2, 3).getValue());
        if (!isNaN(cur) && cur > t) row[2] = cur.toISOString(); // never move it backwards
        sh.getRange(i + 2, 1, 1, 4).setValues([row]); return;
      }
    }
    sh.appendRow(row);
  } finally { lock.releaseLock(); }
}

/* ============================== question banks ============================== */
// Question banks are stored in PropertiesService (up to 500KB each).
// Metadata (name, count, date) goes in the "Question Banks" sheet tab.
// The actual question JSON goes in script properties keyed by bank ID.
// Only managers can read or write them — VAs never get this data.

function getQuestionBanks_() {
  return read_('qbanks').map(function(r) {
    return { id: r.ID, name: r.Name, count: Number(r.Count) || 0, added: r.Added, addedBy: r['Added by'] };
  });
}

function getQuestionBankData_(bankId) {
  var data = PropertiesService.getScriptProperties().getProperty('qbank_' + bankId);
  if (!data) return null;
  return JSON.parse(data);
}

function saveQuestionBank_(bank, me) {
  var name = String(bank.name || '').trim();
  if (!name) throw new Error('Enter a bank name');
  if (!bank.questions || !bank.questions.length) throw new Error('No questions provided');
  var existing = read_('qbanks').find(function(r) { return r.Name === name; });
  if (existing && (!bank.id || existing.ID !== bank.id)) throw new Error('A bank named "' + name + '" already exists');
  var bankId = bank.id || id_('qb');
  var questionsJson = JSON.stringify(bank.questions);
  if (questionsJson.length > 500000) throw new Error('Question bank is too large (500KB limit). Split it into smaller banks.');
  PropertiesService.getScriptProperties().setProperty('qbank_' + bankId, questionsJson);
  upsert_('qbanks', 'ID', { ID: bankId, Name: name, Count: String(bank.questions.length), Added: bank.added || new Date().toISOString(), 'Added by': me.name });
  return { id: bankId, count: bank.questions.length };
}

function deleteQuestionBank_(bankId) {
  if (!bankId) throw new Error('Missing bank ID');
  PropertiesService.getScriptProperties().deleteProperty('qbank_' + bankId);
  deleteWhere_('qbanks', 'ID', bankId);
}
