/**
 * Demo data for the Discovery page (DiscoveryPage.jsx): curated films for special screenings and jury professionals.
 *
 * DEMO DATA, not from the database. Films, festivals and awards are fictional on purpose: presenting real films as
 * "available for programming", or real festivals as having awarded them, would make claims that aren't true.
 * Dr. Anita Roy and Vikram Desai are the same jury members as on the Guests page. Changes stay in memory for the
 * session; nothing is sent (requests and invitations only change this demo state).
 */

export const FILM_CATEGORIES = ['Short Film', 'Feature Film', 'Documentary', 'Animation'];
export const JURY_TYPES = ['Academic', 'Filmmaker', 'Programmer', 'Industry', 'Critic'];
export const JURY_SLOTS = 5;

const INITIAL_FILMS = [
  { id: 'f1', title: 'The Salt Keeper', director: 'Anirban Ghosh', school: 'Film School of the Sundarbans, Kolkata', category: 'Short Film', language: 'Bengali', runtime: 22, year: 2025, country: 'India',
    awards: ['Malabar Film Festival 2025 · Best Short', 'Deccan Shorts 2025 · Jury Mention'], logline: 'An old ferryman refuses to leave his island as the sea rises, and teaches a stranded girl to read the tides.' },
  { id: 'f2', title: 'Kites Over Kolar', director: 'Shalini Hegde', school: 'Western Ghats Film Institute, Mysuru', category: 'Short Film', language: 'Kannada', runtime: 16, year: 2024, country: 'India',
    awards: ['Deccan Shorts 2024 · First Prize', 'Himalayan Screen Awards 2025 · Shortlisted'], logline: 'Two sisters in a mining town build kites from paper pay slips. A luminous, hand-held childhood film.' },
  { id: 'f3', title: 'Night Shift at Platform 9', director: 'Harjeet Gill', school: 'Northern Film Academy, Chandigarh', category: 'Short Film', language: 'Punjabi', runtime: 24, year: 2025, country: 'India',
    awards: ['Monsoon Shorts 2025 · Official Selection'], logline: 'A railway porter works through the night as the last trains leave, and finds a lost child who won’t speak.' },
  { id: 'f4', title: 'Where the River Bends', director: 'Rohan Deshmukh', school: '', category: 'Feature Film', language: 'Marathi', runtime: 108, year: 2025, country: 'India / Canada',
    awards: ['Coastal Lights IFF 2025 · Grand Jury Prize', 'Northern Lights Film Week 2025 · Audience Award'], logline: 'A man returns to his village for his father’s funeral and finds his childhood friend running the family farm. A tender, unhurried drama.' },
  { id: 'f5', title: 'Tin Roof Rain', director: 'Nandita Sen', school: '', category: 'Feature Film', language: 'Hindi', runtime: 96, year: 2025, country: 'India',
    awards: ['Lake City Film Festival 2025 · Best Director'], logline: 'Two women sharing a one-room flat in Mumbai, one a night nurse and one a call-centre worker, quietly build lives of their own.' },
  { id: 'f6', title: 'The Last Projectionist', director: 'Mira Chacko', school: '', category: 'Documentary', language: 'Malayalam', runtime: 74, year: 2024, country: 'India',
    awards: ['Himalayan Screen Awards 2024 · Best Documentary', 'Malabar Film Festival 2024 · Audience Choice'], logline: 'The final year of a single-screen cinema in Thrissur, told through the man who has run its projector for 41 years.' },
  { id: 'f7', title: 'Paper Boats', director: 'Ishaan Verma', school: 'National Animation Studio, Hyderabad', category: 'Animation', language: 'No dialogue', runtime: 9, year: 2025, country: 'India',
    awards: ['Toon Harbour 2025 · Best Student Animation'], logline: 'A boy folds boats from his late grandfather’s letters and sends them down the monsoon gutters.' },
  { id: 'f8', title: 'Borderland Radio', director: 'Kesang Lhamo', school: '', category: 'Documentary', language: 'Hindi, Tibetan', runtime: 82, year: 2025, country: 'India / Nepal',
    awards: ['Coastal Lights IFF 2025 · Official Selection'], logline: 'A community radio station in a mountain town keeps three generations connected through landslides and elections.' },
];

const INITIAL_JURY = [
  { id: 'j1', name: 'Dr. Anita Roy', role: 'Film critic & educator', type: 'Academic', city: 'Mumbai, India', expertise: ['Short Film', 'Documentary', 'Feature Film'], pastJuries: ['Lake City Film Festival 2023', 'Monsoon Shorts 2022', 'Deccan Shorts 2021'], rating: 4.9, reviews: 12, available: true, status: 'Confirmed', bio: 'Teaches film studies and writes on South Asian cinema. Jury chair this year.' },
  { id: 'j2', name: 'Vikram Desai', role: 'Independent filmmaker', type: 'Filmmaker', city: 'Pune, India', expertise: ['Feature Film', 'Documentary', 'Animation'], pastJuries: ['Coastal Lights IFF 2024', 'Monsoon Shorts 2023'], rating: 4.7, reviews: 8, available: true, status: 'Confirmed', bio: 'Two features and a dozen shorts. Mentors first-time directors.' },
  { id: 'j3', name: 'Priyanka Nair', role: 'Festival programmer', type: 'Programmer', city: 'Bengaluru, India', expertise: ['Short Film', 'Student Film', 'Animation'], pastJuries: ['Deccan Shorts 2024', 'Toon Harbour 2023', 'Lake City Film Festival 2022'], rating: 4.8, reviews: 15, available: true, status: 'Invited', bio: 'Programmes shorts for three regional festivals.' },
  { id: 'j4', name: 'Rajesh Khurana', role: 'Distribution executive', type: 'Industry', city: 'Mumbai, India', expertise: ['Feature Film', 'Documentary', 'World Cinema'], pastJuries: ['Coastal Lights IFF 2022', 'Northern Lights Film Week 2021'], rating: 4.5, reviews: 6, available: true, status: 'Available', bio: 'Acquisitions for an independent distributor.' },
  { id: 'j5', name: 'Kiran Malhotra', role: 'Film journalist', type: 'Critic', city: 'Delhi, India', expertise: ['Short Film', 'Documentary', 'South Asian Cinema'], pastJuries: ['Monsoon Shorts 2022', 'Himalayan Screen Awards 2023'], rating: 4.6, reviews: 14, available: true, status: 'Available', bio: 'Writes for a national daily and hosts a cinema podcast.' },
  { id: 'j6', name: 'Meenakshi Iyer', role: 'Documentary filmmaker', type: 'Filmmaker', city: 'Chennai, India', expertise: ['Documentary', 'Short Film', 'Social Impact'], pastJuries: ['Malabar Film Festival 2024', 'Himalayan Screen Awards 2023'], rating: 4.4, reviews: 5, available: true, status: 'Invited', bio: 'Long-form documentaries on labour and migration.' },
  { id: 'j7', name: 'Dr. Arjun Patil', role: 'Film academic', type: 'Academic', city: 'Ahmedabad, India', expertise: ['Animation', 'Student Film', 'Experimental'], pastJuries: ['Toon Harbour 2024', 'Deccan Shorts 2023'], rating: 4.3, reviews: 4, available: true, status: 'Available', bio: 'Heads an animation department; researches experimental film.' },
  { id: 'j8', name: 'Sneha Reddy', role: 'Producer & curator', type: 'Industry', city: 'Hyderabad, India', expertise: ['Feature Film', 'Regional Cinema', 'Co-production'], pastJuries: ['Lake City Film Festival 2024', 'Coastal Lights IFF 2022'], rating: 4.7, reviews: 9, available: false, unavailableReason: 'Committed elsewhere: Coastal Lights IFF, same week', status: 'Available', bio: 'Produces regional-language features and curates a co-production market.' },
  { id: 'j9', name: 'Daniel Lim', role: 'International programmer', type: 'Programmer', city: 'Singapore', expertise: ['World Cinema', 'Short Film', 'Asian Cinema'], pastJuries: ['Northern Lights Film Week 2024', 'Coastal Lights IFF 2023', 'Toon Harbour 2022'], rating: 4.9, reviews: 18, available: true, status: 'Available', bio: 'Programmes Asian cinema for festivals across the region.' },
];

let state = null;

export function getDiscovery() {
  if (!state) {
    state = {
      films: INITIAL_FILMS.map((f) => ({ ...f, saved: false, request: null })),
      jury: INITIAL_JURY.map((j) => ({ ...j })),
    };
  }
  return state;
}

export function saveDiscovery(next) {
  state = next;
}

export const initialsOfName = (name) => String(name).replace(/^Dr\.\s*/, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
