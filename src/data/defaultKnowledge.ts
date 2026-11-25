import type { KnowledgeSource } from '../types';

export const SAMPLE_PROJECT_CONTENT = `Project Name: The Aurelia Residences
Developer: Aurelia Atelier Developments Ltd.
Location: Dr. Annie Besant Road, Worli Sea Face, South Mumbai 400018
RERA Registration Number: P51900048210 (MahaRERA Registered)
Project Scale: 2.4 Acres Freehold Land Parcel · Single 48-Storey Architectural Tower · 96 Exclusive Residences (2 Residences per Wing)
Possession Timeline: Expected Possession in December 2027 (Structure completed up to 34th habitable slab as of Q4 2026)

1. Residence Configurations & All-Inclusive Pricing (Floor Rise Applicable Above 15th Floor)
- 2 BHK Grand Residence:
  • RERA Carpet Area: 1,140 sq.ft. + 115 sq.ft. Private Sea-Facing Sundeck (Total Usable Area: 1,255 sq.ft.)
  • Ceiling Height: 11.2 ft clear floor-to-slab
  • Parking: 2 Covered Mechanical Podium Bays
  • Starting All-Inclusive Price: ₹6.45 Cr* (Excludes stamp duty & registration)
- 3 BHK Sky Residence:
  • RERA Carpet Area: 1,685 sq.ft. + 165 sq.ft. Wrap-Around Deck (Total Usable Area: 1,850 sq.ft.)
  • Ceiling Height: 11.5 ft clear floor-to-slab
  • Parking: 2 Covered Side-by-Side Bays
  • Starting All-Inclusive Price: ₹9.80 Cr* (Excludes stamp duty & registration)
- 4 BHK Imperial Suite (Upper Decks, Floors 36–46):
  • RERA Carpet Area: 2,490 sq.ft. + 240 sq.ft. Panorama Terrace (Total Usable Area: 2,730 sq.ft.)
  • Private Elevator Lobby & Separate Service Entrance
  • Parking: 3 Covered Bays with Dedicated 22kW EV Fast Charger
  • Starting All-Inclusive Price: ₹15.60 Cr* (Excludes stamp duty & registration)

2. Construction-Linked Payment Plan (CLP 10:20:30:30:10)
- Booking Token & Allotment: 10% of Agreement Value (upon signing Application Form)
- Execution & Registration of Agreement for Sale: 10% (within 30 days of booking)
- Completion of Superstructure (48th Slab): 20%
- Completion of Facade Glazing, MEP & Internal Finishes: 30%
- Receipt of Occupation Certificate (OC) & Notice of Possession: 20%
- Final Handover & Key Possession: 10%
*Note: Early-bird subvention or customized milestone schedules are subject to management approval at the time of booking.*

3. Curated Amenities & Specifications (Club Aurelia — 18,000 sq.ft.)
- Level 7 Podium Wellness Deck: 25-meter temperature-controlled infinity lap pool overlooking the Arabian Sea, sunken travertine cabanas, and landscaped olive grove courtyard.
- Club Aurelia (Levels 7 & 8): Private residents' lounge & library, Michelin-grade demonstration kitchen for private dining, acoustic screening room (16 seats), and executive boardroom suites.
- Fitness & Longevity Studio: Technogym Artis suite, dedicated Reformer Pilates studio, Himalayan salt sauna, cold plunge, and private spa treatment rooms.
- Sustainability & Engineering: IGBC Platinum Pre-Certified green building, double-glazed low-E bronze-anodized facade, VRV central air-conditioning by Daikin, Italian Botticino marble flooring in living/dining, and 5-tier biometric access control.

4. Location & Connectivity Highlights
- Worli Sea Face Promenade: 2 mins walk (180 meters)
- Mumbai Coastal Road Entry Interchange: 3 mins drive
- Bandra-Worli Sea Link Toll Plaza: 6 mins drive
- Lower Parel Corporate District (One World Centre / Peninsula Corporate Park): 10 mins drive
- Chhatrapati Shivaji Maharaj International Airport (T2 via Sea Link & Western Express): 28 mins drive
- Nearby Social Infrastructure: Podar International School (7 mins), Breach Candy Hospital (12 mins), Four Seasons & St. Regis Hotels (8 mins).`;

export const DEFAULT_KNOWLEDGE_SOURCES: KnowledgeSource[] = [
  {
    id: 'sample-aurelia-residences',
    title: 'The Aurelia Residences — Worli Project Dossier',
    type: 'note',
    content: SAMPLE_PROJECT_CONTENT,
    charCount: SAMPLE_PROJECT_CONTENT.length,
    isActive: true,
    isSample: true,
    authorId: 'sample-seed',
    addedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

export const STARTER_PROMPTS = [
  'What 2 BHK & 3 BHK configurations are available?',
  'Share the payment plan and possession timeline',
  'List the key amenities & location highlights',
  'Compare carpet area and pricing across all units',
];
