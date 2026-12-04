/**
 * Seed data for the Submissions demo layer (ADR 0011). Fictional films, people and addresses (.example).
 *
 * Films say WHERE they are by stage index (0 = the festival's first review stage, as configured in Settings ›
 * Review Stages), 'intake' or 'rejected'; the store maps indexes to the festival's real stage ids at start-up.
 * The selected films are the ones on the demo Schedule (core/data/demoSchedule.js), so the demo tells one story.
 * Ids live in high ranges that never collide with real rows.
 */

export const FILM_ID_BASE = 970000;
export const JURY_ID_BASE = 990000;

export const FILM_CATEGORIES = ['Short Film', 'Feature Film', 'Documentary', 'Animation', 'Student Film'];

/** Awards used when the festival's stages don't name their own (award_criteria). */
export const DEMO_AWARDS = ['Best Film', 'Best Director', 'Best Documentary', 'Best Animation', 'Audience Choice'];

/** The jury panel (the same people as the Discovery demo). */
export const DEMO_JURY = [
  { key: 'anita', name: 'Dr. Anita Roy', email: 'anita.roy@university.example' },
  { key: 'vikram', name: 'Vikram Desai', email: 'vikram@desaifilms.example' },
  { key: 'priyanka', name: 'Priyanka Nair', email: 'priyanka@programmers.example' },
  { key: 'meenakshi', name: 'Meenakshi Iyer', email: 'meenakshi@docs.example' },
  { key: 'daniel', name: 'Daniel Lim', email: 'daniel@asiancinema.example' },
];

/** The backend's default flags for a festival (settings.controller listFlags). */
export const DEMO_FLAGS = [
  { key: 'high-priority', label: 'High Priority', color: '#e05252' },
  { key: 'needs-review', label: 'Needs Review', color: '#d97706' },
  { key: 'strong-contender', label: 'Strong Contender', color: '#10b981' },
  { key: 'special-interest', label: 'Special Interest', color: '#3b82f6' },
];

/**
 * where: 'intake' | 'rejected' | stage index. nominated: award names; winner: the award (or awards) it won.
 * flag: a DEMO_FLAGS key. reject: the reason. q: how strong the film is (0..1), which shapes its scores.
 */
export const DEMO_FILMS = [
  // Winner stage
  { title: 'Blue Hour', director: 'Tanvi Shah', category: 'Feature Film', runtime: 94, country: 'India', where: 5, q: 0.95, nominated: ['Best Film', 'Audience Choice'], winner: 'Best Film', synopsis: 'Two estranged sisters drive across the Deccan to scatter their father’s ashes.' },
  { title: 'The Long Walk', director: 'Deepa Rao', category: 'Feature Film', runtime: 98, country: 'India', where: 5, q: 0.93, nominated: ['Best Director', 'Best Film'], winner: 'Best Director', flag: 'strong-contender', synopsis: 'A migrant worker walks home 900 km during the lockdown.' },
  { title: 'Last Light in Leh', director: 'Tenzin Dorje', category: 'Documentary', runtime: 98, country: 'India', where: 5, q: 0.92, nominated: ['Best Documentary'], winner: 'Best Documentary', synopsis: 'A winter with the last nomadic herders of Changthang.' },
  { title: 'Paper Moon', director: 'Kiran Das', category: 'Animation', runtime: 68, country: 'India', where: 5, q: 0.9, nominated: ['Best Animation', 'Audience Choice'], winner: ['Best Animation', 'Audience Choice'], synopsis: 'A paper-cut fable about a girl who mails letters to the moon.' },
  // Finalist stage
  { title: 'Dust & Dreams', director: 'Fatima Ali', category: 'Feature Film', runtime: 84, country: 'India', where: 4, q: 0.88, nominated: ['Best Film', 'Audience Choice'], synopsis: 'A wrestler from Haryana fights for a place on the national team.' },
  { title: 'Voices Unheard', director: 'Maya Singh', category: 'Documentary', runtime: 82, country: 'India', where: 4, q: 0.87, nominated: ['Best Documentary'], flag: 'special-interest', synopsis: 'Sign-language poets of Kolkata take their work to the stage.' },
  { title: 'Salt & Smoke', director: 'Arjun Mehta', category: 'Feature Film', runtime: 96, country: 'India', where: 4, q: 0.86, nominated: ['Best Director'], synopsis: 'A Goa fisherman is pulled into a smuggling ring.' },
  { title: 'The Red Bicycle', director: 'Rahul Jain', category: 'Feature Film', runtime: 71, country: 'India', where: 4, q: 0.84, nominated: ['Audience Choice'], synopsis: 'A boy in Jaipur saves for a bicycle one coin at a time.' },
  { title: 'Mill Workers', director: 'Imran Qureshi', category: 'Documentary', runtime: 76, country: 'India', where: 4, q: 0.85, nominated: ['Best Documentary'], synopsis: 'The last textile mill in Mumbai’s Girangaon.' },
  // Jury & Voting stage
  { title: 'Monsoon Letters', director: 'Neha Kapoor', category: 'Feature Film', runtime: 92, country: 'India', where: 3, q: 0.82, nominated: ['Best Film'], synopsis: 'Pen pals across Kerala and Assam meet after twenty years.' },
  { title: 'The Quiet Hours', director: 'Sameer Khan', category: 'Feature Film', runtime: 105, country: 'India', where: 3, q: 0.8, nominated: ['Best Director'], synopsis: 'A night-shift nurse and a sleepless city.' },
  { title: 'Small Town Static', director: 'Ritu Nair', category: 'Feature Film', runtime: 74, country: 'India', where: 3, q: 0.78, nominated: ['Audience Choice'], synopsis: 'A pirate radio station shakes up a sleepy hill town.' },
  { title: 'Under the Neem Tree', director: 'Vikram Bose', category: 'Feature Film', runtime: 95, country: 'India', where: 3, q: 0.79, nominated: ['Best Film'], synopsis: 'Three generations argue over the family tree, literally.' },
  { title: 'Tea Garden Songs', director: 'Mitali Das', category: 'Documentary', runtime: 72, country: 'India', where: 3, q: 0.81, nominated: ['Best Documentary'], synopsis: 'Work songs of Assam’s tea pickers.' },
  { title: 'Midnight Rickshaw', director: 'Ananya Rao', category: 'Feature Film', runtime: 81, country: 'India', where: 3, q: 0.77, nominated: ['Audience Choice'], synopsis: 'One rickshaw, one night, five passengers.' },
  // Nominations stage
  { title: 'The River Remembers', director: 'Leela Menon', category: 'Documentary', runtime: 88, country: 'India', where: 2, q: 0.8, nominated: ['Best Documentary'], synopsis: 'Communities along the Periyar, a decade after the floods.' },
  { title: 'Ground Zero Diaries', director: 'Kavya Iyer', category: 'Documentary', runtime: 85, country: 'India', where: 2, q: 0.76, nominated: ['Best Documentary'], synopsis: 'Reporters on India’s climate front lines.' },
  { title: 'Archive Fever', director: 'Sunil Varma', category: 'Documentary', runtime: 70, country: 'India', where: 2, q: 0.74, synopsis: 'Restoring a lost 1970s Malayalam film reel by reel.' },
  { title: 'Salt Pan Stories', director: 'Hari Patel', category: 'Documentary', runtime: 79, country: 'India', where: 2, q: 0.75, synopsis: 'A season in the salt pans of the Little Rann.' },
  { title: 'Homecoming', director: 'Aisha Siddiqui', category: 'Feature Film', runtime: 104, country: 'India', where: 2, q: 0.83, nominated: ['Best Film'], flag: 'high-priority', synopsis: 'A soldier returns to a village that has moved on without him.' },
  { title: 'Clay Horses', director: 'Ishita Bose', category: 'Student Film', runtime: 18, country: 'India', where: 2, q: 0.72, nominated: ['Audience Choice'], synopsis: 'A potter’s son must choose between the family kiln and a city scholarship.' },
  { title: 'The Ferryman’s Daughter', director: 'Joel D’Souza', category: 'Animation', runtime: 12, country: 'India', where: 2, q: 0.79, nominated: ['Best Animation'], synopsis: 'A hand-drawn river journey through one girl’s last summer at home.' },
  // Round 2
  { title: 'Rust and Rain', director: 'Pooja Menon', category: 'Short Film', runtime: 22, country: 'India', where: 1, q: 0.7, synopsis: 'An old mechanic restores the car his late wife loved.' },
  { title: 'A Room in Matunga', director: 'Anand Kulkarni', category: 'Short Film', runtime: 19, country: 'India', where: 1, q: 0.68, synopsis: 'Two strangers share a rented room on alternate shifts and never meet.' },
  { title: 'Monsoon Chess', director: 'Rehan Ali', category: 'Student Film', runtime: 14, country: 'India', where: 1, q: 0.66, flag: 'needs-review', synopsis: 'A schoolboy challenges the local chess champion during a week of floods.' },
  { title: 'Night Bus to Hampi', director: 'Divya Rao', category: 'Short Film', runtime: 26, country: 'India', where: 1, q: 0.71, synopsis: 'Passengers on an overnight bus trade the stories they’ve never told.' },
  { title: 'Inkpot', director: 'Sara Thomas', category: 'Animation', runtime: 9, country: 'India', where: 1, q: 0.69, synopsis: 'A drop of ink escapes a fountain pen and paints its way home.' },
  // Round 1
  { title: 'The Last Tram', director: 'Ritwik Sen', category: 'Short Film', runtime: 17, country: 'India', where: 0, q: 0.64, synopsis: 'A tram driver’s final run before Kolkata retires his route.' },
  { title: 'Borrowed Shoes', director: 'Aman Gill', category: 'Student Film', runtime: 11, country: 'India', where: 0, q: 0.58, synopsis: 'Two brothers share one pair of school shoes for a whole term.' },
  { title: 'Lantern Festival', director: 'Mei Tanaka', category: 'Animation', runtime: 8, country: 'Japan', where: 0, q: 0.67, synopsis: 'A paper lantern drifts across a town and through the lives below.' },
  { title: 'Quiet Harbour', director: 'Elena Costa', category: 'Documentary', runtime: 52, country: 'Portugal', where: 0, q: 0.62, synopsis: 'The last sardine cannery of a coastal town, through the women who run it.' },
  { title: 'Pickle Season', director: 'Gayatri Joshi', category: 'Short Film', runtime: 15, country: 'India', where: 0, q: 0.6, synopsis: 'Three generations of women, one kitchen and a summer of mangoes.' },
  { title: 'Signal Lost', director: 'Omar Haddad', category: 'Short Film', runtime: 21, country: 'Lebanon', where: 0, q: 0.63, synopsis: 'A radio operator keeps a village connected through a long blackout.' },
  { title: 'Grandmother’s Radio', director: 'Nikhil Bhat', category: 'Documentary', runtime: 38, country: 'India', where: 0, q: 0.61, synopsis: 'A family rebuilds the valve radio that carried news of independence.' },
  // Intake (new, not assigned yet)
  { title: 'Cotton Candy Summer', director: 'Riya Malhotra', category: 'Short Film', runtime: 13, country: 'India', where: 'intake', synopsis: 'A fairground worker’s daughter spends her last summer before college at the carnival.' },
  { title: 'The Weaver', director: 'Lakshmi Rao', category: 'Documentary', runtime: 44, country: 'India', where: 'intake', synopsis: 'A Kanchipuram silk weaver trains the last apprentice of her lane.' },
  { title: 'Paper Planes Over Pune', director: 'Kabir Joshi', category: 'Student Film', runtime: 10, country: 'India', where: 'intake', synopsis: 'Hostel friends race paper planes on the night before results.' },
  { title: 'Echo Valley', director: 'Marcus Lee', category: 'Feature Film', runtime: 88, country: 'United States', where: 'intake', synopsis: 'A sound recordist returns to the canyon where her brother disappeared.' },
  // Rejected
  { title: 'Static Hearts', director: 'Dev Arora', category: 'Short Film', runtime: 30, country: 'India', where: 'rejected', reject: 'Runtime exceeds the short film limit for this category.', synopsis: 'Two radio hosts fall for each other on air without meeting.' },
  { title: 'Neon Alley', director: 'Sam Pereira', category: 'Short Film', runtime: 16, country: 'India', where: 'rejected', reject: 'The screener link is private and access wasn’t shared after two reminders.', synopsis: 'A night in the life of a street-food lane.' },
  { title: 'Blue Ink', director: 'Tanya Roy', category: 'Student Film', runtime: 12, country: 'India', where: 'rejected', reject: 'Duplicate of an entry already submitted in the Student Film category.', synopsis: 'A girl writes letters to her future self.' },
  { title: 'The Long Drive', director: 'Paul Mendes', category: 'Feature Film', runtime: 99, country: 'United Kingdom', where: 'rejected', reject: 'Premiered online before the festival, so it doesn’t meet the premiere rules.', synopsis: 'A father and son drive the length of Britain in a borrowed van.' },
];

/** Used when the festival's review stages can't be read: the same six stages as the demo festival's Settings. */
export const FALLBACK_STAGES = [
  { unique_name: 'Round 1: Screening', review_type: 'star_based', star_scale: 5, auto_advance_cutoff: 4.5, auto_reject_cutoff: 3, criteria: ['direction:Directorial Vision', 'screenplay:Screenplay & Narrative', 'cinematography:Cinematography', 'sound:Sound & Audio Design'] },
  { unique_name: 'Round 2: Consideration', review_type: 'star_based', star_scale: 10, auto_advance_cutoff: 8.5, auto_reject_cutoff: 6, criteria: ['narrative_depth:Narrative Depth', 'pacing:Pacing & Flow', 'editing:Editing & Rhythm', 'score:Music & Original Score'] },
  { unique_name: 'Official Selection Nominations', review_type: 'vote_based', vote_mode: 'nomination', criteria: [] },
  { unique_name: 'Jury & Voting', review_type: 'star_based', star_scale: 10, auto_advance_cutoff: 8.5, auto_reject_cutoff: 5, criteria: ['artistic_merit:Artistic Merit', 'innovation:Innovation & Originality', 'execution:Technical Execution'] },
  { unique_name: 'Finalist', review_type: 'rank_based', rank_mode: 'top_n', criteria: [] },
  { unique_name: 'Winner', review_type: 'vote_based', vote_mode: 'single', criteria: [] },
];

/** The drawer's built-in scorecard keys (FilmDetailDrawer STANDARD_CRITERIA_DEFINITIONS); demo scores include them. */
export const DRAWER_CRITERIA_KEYS = ['screenplay', 'dialogues', 'writing', 'structure', 'direction', 'acting', 'cinematography', 'production_design'];
