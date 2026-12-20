import { pool } from '../database/db';

const CANONICAL_CATEGORIES = [
  { name_en: 'Electricity', name_hi: 'बिजली और आपूर्ति', icon: 'Zap', requires_photo: false, sort: 1 },
  { name_en: 'Water Supply', name_hi: 'पानी की आपूर्ति', icon: 'Droplets', requires_photo: false, sort: 2 },
  { name_en: 'Plumbing and Drainage', name_hi: 'नलसाजी और जल निकासी', icon: 'Wrench', requires_photo: false, sort: 3 },
  { name_en: 'Lift', name_hi: 'लिफ्ट और एलिवेटर', icon: 'ArrowUpDown', requires_photo: false, sort: 4 },
  { name_en: 'Cleanliness and Garbage', name_hi: 'सफाई और कचरा प्रबंधन', icon: 'Trash2', requires_photo: true, sort: 5 },
  { name_en: 'Security and Gate', name_hi: 'सुरक्षा और मुख्य द्वार', icon: 'Shield', requires_photo: false, sort: 6 },
  { name_en: 'Parking', name_hi: 'पार्किंग और वाहन', icon: 'Car', requires_photo: false, sort: 7 },
  { name_en: 'Noise and Nuisance', name_hi: 'शोर और उपद्रव', icon: 'Volume2', requires_photo: false, sort: 8 },
  { name_en: 'Swimming Pool', name_hi: 'स्विमिंग पूल', icon: 'Droplets', requires_photo: false, sort: 9 },
  { name_en: 'Gym', name_hi: 'जिम और फिटनेस', icon: 'Activity', requires_photo: false, sort: 10 },
  { name_en: 'Clubhouse and Party Hall', name_hi: 'क्लबहाउस और पार्टी हॉल', icon: 'Building', requires_photo: false, sort: 11 },
  { name_en: 'Garden and Play Area', name_hi: 'बगीचा और खेल क्षेत्र', icon: 'Sparkles', requires_photo: false, sort: 12 },
  { name_en: 'Pest Control', name_hi: 'कीट नियंत्रण', icon: 'AlertTriangle', requires_photo: true, sort: 13 },
  { name_en: 'Maintenance and Repairs', name_hi: 'रखरखाव और मरम्मत', icon: 'Wrench', requires_photo: true, sort: 14 },
  { name_en: 'Billing and Charges', name_hi: 'बिलिंग और शुल्क', icon: 'FileText', requires_photo: false, sort: 15 },
  { name_en: 'Others', name_hi: 'अन्य समस्याएं', icon: 'HelpCircle', requires_photo: false, sort: 16 },
];

const OPEN_HOURS = {
  '0': { open: '06:00', close: '22:00', enabled: true },
  '1': { open: '06:00', close: '22:00', enabled: true },
  '2': { open: '06:00', close: '22:00', enabled: true },
  '3': { open: '06:00', close: '22:00', enabled: true },
  '4': { open: '06:00', close: '22:00', enabled: true },
  '5': { open: '06:00', close: '22:00', enabled: true },
  '6': { open: '06:00', close: '22:00', enabled: true },
};

const DEMO_AMENITIES = [
  {
    type: 'CLUBHOUSE',
    name_en: 'Clubhouse',
    name_hi: 'क्लबहाउस',
    description_en: 'Spacious banquet hall with seating for up to 100 people, stage, and attached pantry for community celebrations.',
    description_hi: 'सामुदायिक समारोहों के लिए 100 लोगों के बैठने की क्षमता, मंच और संलग्न पेंट्री के साथ विशाल हॉल।',
    rules_en: '1. Music off by 10:00 PM.\n2. Catering cleanup is resident responsibility.',
    rules_hi: '1. रात 10:00 बजे तक संगीत बंद होना चाहिए।\n2. खानपान की सफाई निवासी की जिम्मेदारी है।',
    capacity_total: 100,
    mode: 'EXCLUSIVE',
    slot_minutes: 120,
    min_slots: 1,
    max_slots: 4,
    advance_days_max: 30,
    min_notice_hours: 2,
    max_bookings_per_flat_per_week: 2,
    max_guests: 100,
    fee_mode: 'PER_SLOT',
    fee_paise: 150000,
    deposit_paise: 300000,
    fee_collection: 'COLLECT_BEFORE_CONFIRM',
    hold_hours: 24,
    requires_approval: false,
    cancellation_free_hours: 24,
  },
  {
    type: 'POOL',
    name_en: 'Swimming Pool',
    name_hi: 'स्विमिंग पूल',
    description_en: 'Olympic-size filtered swimming pool with dedicated lap lanes and shallow section for kids.',
    description_hi: 'समर्पित लैप लेन और बच्चों के लिए उथले हिस्से के साथ साफ स्विमिंग पूल।',
    rules_en: '1. Proper nylon swimwear mandatory.\n2. Shower before entering the pool.',
    rules_hi: '1. उचित नायलॉन स्विमवियर अनिवार्य है।\n2. पूल में प्रवेश से पहले स्नान करें।',
    capacity_total: 20,
    mode: 'CAPACITY',
    slot_minutes: 60,
    min_slots: 1,
    max_slots: 2,
    advance_days_max: 7,
    min_notice_hours: 1,
    max_bookings_per_flat_per_week: 4,
    max_guests: 4,
    fee_mode: 'PER_SLOT',
    fee_paise: 5000,
    deposit_paise: 0,
    fee_collection: 'COLLECT_BEFORE_CONFIRM',
    hold_hours: 2,
    requires_approval: false,
    cancellation_free_hours: 12,
  },
  {
    type: 'GYM',
    name_en: 'Gym',
    name_hi: 'जिम',
    description_en: 'Fully air-conditioned fitness center equipped with modern treadmills, ellipticals, free weights, and multi-gym stations.',
    description_hi: 'आधुनिक ट्रेडमिल, मुफ्त वजन और मल्टी-जिम स्टेशनों से सुसज्जित वातानुकूलित फिटनेस सेंटर।',
    rules_en: '1. Clean indoor gym shoes mandatory.\n2. Wipe down machines after use.',
    rules_hi: '1. साफ इनडोर जिम के जूते अनिवार्य हैं।\n2. उपयोग के बाद मशीनों को साफ करें।',
    capacity_total: 15,
    mode: 'CAPACITY',
    slot_minutes: 60,
    min_slots: 1,
    max_slots: 2,
    advance_days_max: 7,
    min_notice_hours: 1,
    max_bookings_per_flat_per_week: 7,
    max_guests: 1,
    fee_mode: 'NONE',
    fee_paise: 0,
    deposit_paise: 0,
    fee_collection: 'COLLECT_BEFORE_CONFIRM',
    hold_hours: 2,
    requires_approval: false,
    cancellation_free_hours: 6,
  },
  {
    type: 'COURT',
    name_en: 'Badminton Court',
    name_hi: 'बैडमिंटन कोर्ट',
    description_en: 'Indoor synthetic-floored professional badminton court with overhead LED sports lighting.',
    description_hi: 'ओवरहेड एलईडी स्पोर्ट्स लाइटिंग के साथ इनडोर सिंथेटिक-फ्लोर बैडमिंटन कोर्ट।',
    rules_en: '1. Non-marking gum-sole badminton shoes mandatory.\n2. Bring your own rackets and shuttlecocks.',
    rules_hi: '1. नॉन-मार्किंग गम-सोल बैडमिंटन के जूते अनिवार्य हैं।\n2. अपने रैकेट और शटलकॉक साथ लाएं।',
    capacity_total: 4,
    mode: 'EXCLUSIVE',
    slot_minutes: 60,
    min_slots: 1,
    max_slots: 2,
    advance_days_max: 7,
    min_notice_hours: 1,
    max_bookings_per_flat_per_week: 3,
    max_guests: 4,
    fee_mode: 'PER_SLOT',
    fee_paise: 10000,
    deposit_paise: 0,
    fee_collection: 'COLLECT_BEFORE_CONFIRM',
    hold_hours: 2,
    requires_approval: false,
    cancellation_free_hours: 12,
  },
  {
    type: 'HALL',
    name_en: 'Party Hall',
    name_hi: 'पार्टी हॉल',
    description_en: 'Multi-purpose indoor community hall suitable for birthday parties, private get-togethers, and society meetings.',
    description_hi: 'जन्मदिन पार्टियों, निजी समारोहों और समाज की बैठकों के लिए उपयुक्त बहुउद्देशीय हॉल।',
    rules_en: '1. Respect quiet hours after 10:30 PM.\n2. Return hall in tidy condition.',
    rules_hi: '1. रात 10:30 बजे के बाद शांति का ध्यान रखें।\n2. हॉल को साफ सुथरी स्थिति में वापस करें।',
    capacity_total: 60,
    mode: 'EXCLUSIVE',
    slot_minutes: 180,
    min_slots: 1,
    max_slots: 3,
    advance_days_max: 30,
    min_notice_hours: 2,
    max_bookings_per_flat_per_week: 2,
    max_guests: 60,
    fee_mode: 'PER_SLOT',
    fee_paise: 250000,
    deposit_paise: 500000,
    fee_collection: 'COLLECT_BEFORE_CONFIRM',
    hold_hours: 24,
    requires_approval: false,
    cancellation_free_hours: 24,
  },
];

export async function ensureDefaults() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.is_super_admin', 'true', true)");

    const socRes = await client.query('SELECT id, name FROM society');
    console.log(`Ensuring defaults across ${socRes.rows.length} societies...`);

    for (const soc of socRes.rows) {
      console.log(`Processing society: ${soc.name} (${soc.id})`);

      // 1. Ensure 16 canonical categories
      for (const cat of CANONICAL_CATEGORIES) {
        await client.query(
          `INSERT INTO category (society_id, name_en, name_hi, icon, requires_photo, sort, active)
           VALUES ($1, $2, $3, $4, $5, $6, TRUE)
           ON CONFLICT (society_id, name_en) DO UPDATE
           SET name_hi = EXCLUDED.name_hi,
               icon = EXCLUDED.icon,
               requires_photo = EXCLUDED.requires_photo,
               sort = EXCLUDED.sort,
               active = TRUE`,
          [soc.id, cat.name_en, cat.name_hi, cat.icon, cat.requires_photo, cat.sort],
        );
      }

      // 2. Ensure demo amenities (in dev/demo)
      const isDevOrDemo = process.env.NODE_ENV !== 'production';
      if (isDevOrDemo) {
        for (const am of DEMO_AMENITIES) {
          const exists = await client.query(
            `SELECT id FROM amenity WHERE society_id = $1 AND (name_en = $2 OR type = $3)`,
            [soc.id, am.name_en, am.type],
          );
          if (exists.rowCount === 0) {
            await client.query(
              `INSERT INTO amenity (
                society_id, type, name_en, name_hi, description_en, description_hi,
                rules_en, rules_hi, capacity_total, mode, open_hours,
                slot_minutes, min_slots, max_slots, advance_days_max, min_notice_hours,
                max_bookings_per_flat_per_week, max_guests, fee_mode, fee_paise, deposit_paise,
                fee_collection, hold_hours, requires_approval, cancellation_free_hours, active
              ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,TRUE)`,
              [
                soc.id, am.type, am.name_en, am.name_hi, am.description_en, am.description_hi,
                am.rules_en, am.rules_hi, am.capacity_total, am.mode, JSON.stringify(OPEN_HOURS),
                am.slot_minutes, am.min_slots, am.max_slots, am.advance_days_max, am.min_notice_hours,
                am.max_bookings_per_flat_per_week, am.max_guests, am.fee_mode, am.fee_paise, am.deposit_paise,
                am.fee_collection, am.hold_hours, am.requires_approval, am.cancellation_free_hours,
              ],
            );
          }
        }
      }
    }

    await client.query('COMMIT');
    console.log('Default categories and amenities successfully ensured.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  ensureDefaults()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Error ensuring defaults:', err);
      process.exit(1);
    });
}

