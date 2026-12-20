-- ==============================================================================
-- GrievEase Migration 0011: Seed Default Categories and Amenities
-- Guarantees the 16 standard grievance categories and 5 core amenities per society
-- ==============================================================================

DO $$
DECLARE
  soc RECORD;
  open_hours_json JSONB := '{
    "0": {"open": "06:00", "close": "22:00", "enabled": true},
    "1": {"open": "06:00", "close": "22:00", "enabled": true},
    "2": {"open": "06:00", "close": "22:00", "enabled": true},
    "3": {"open": "06:00", "close": "22:00", "enabled": true},
    "4": {"open": "06:00", "close": "22:00", "enabled": true},
    "5": {"open": "06:00", "close": "22:00", "enabled": true},
    "6": {"open": "06:00", "close": "22:00", "enabled": true}
  }'::jsonb;
BEGIN
  -- Enable admin access to bypass tenant RLS during migration (transaction-scoped)
  PERFORM set_config('app.is_super_admin', 'true', true);

  -- 1. Remove old unreferenced demo categories to ensure clean standard seed
  DELETE FROM category
  WHERE id NOT IN (
    SELECT category_id FROM grievance WHERE category_id IS NOT NULL
  );

  -- 2. Loop through each society and seed categories and amenities
  FOR soc IN SELECT id, name FROM society LOOP

    -- (A) 16 Standard Grievance Categories
    INSERT INTO category (society_id, name_en, name_hi, icon, requires_photo, sort, active)
    VALUES
      (soc.id, 'Electricity', 'बिजली और आपूर्ति', 'Zap', FALSE, 1, TRUE),
      (soc.id, 'Water Supply', 'पानी की आपूर्ति', 'Droplets', FALSE, 2, TRUE),
      (soc.id, 'Plumbing and Drainage', 'नलसाजी और जल निकासी', 'Wrench', FALSE, 3, TRUE),
      (soc.id, 'Lift', 'लिफ्ट और एलिवेटर', 'ArrowUpDown', FALSE, 4, TRUE),
      (soc.id, 'Cleanliness and Garbage', 'सफाई और कचरा प्रबंधन', 'Trash2', TRUE, 5, TRUE),
      (soc.id, 'Security and Gate', 'सुरक्षा और मुख्य द्वार', 'Shield', FALSE, 6, TRUE),
      (soc.id, 'Parking', 'पार्किंग और वाहन', 'Car', FALSE, 7, TRUE),
      (soc.id, 'Noise and Nuisance', 'शोर और उपद्रव', 'Volume2', FALSE, 8, TRUE),
      (soc.id, 'Swimming Pool', 'स्विमिंग पूल', 'Droplets', FALSE, 9, TRUE),
      (soc.id, 'Gym', 'जिम और फिटनेस', 'Activity', FALSE, 10, TRUE),
      (soc.id, 'Clubhouse and Party Hall', 'क्लबहाउस और पार्टी हॉल', 'Building', FALSE, 11, TRUE),
      (soc.id, 'Garden and Play Area', 'बगीचा और खेल क्षेत्र', 'Sparkles', FALSE, 12, TRUE),
      (soc.id, 'Pest Control', 'कीट नियंत्रण', 'AlertTriangle', TRUE, 13, TRUE),
      (soc.id, 'Maintenance and Repairs', 'रखरखाव और मरम्मत', 'Wrench', TRUE, 14, TRUE),
      (soc.id, 'Billing and Charges', 'बिलिंग और शुल्क', 'FileText', FALSE, 15, TRUE),
      (soc.id, 'Others', 'अन्य समस्याएं', 'HelpCircle', FALSE, 16, TRUE)
    ON CONFLICT (society_id, name_en) DO UPDATE
    SET name_hi = EXCLUDED.name_hi, icon = EXCLUDED.icon, requires_photo = EXCLUDED.requires_photo, sort = EXCLUDED.sort, active = TRUE;

    -- (B) 5 Core Society Amenities
    -- 1. Clubhouse Banquet Hall
    IF NOT EXISTS (SELECT 1 FROM amenity WHERE society_id = soc.id AND type = 'CLUBHOUSE') THEN
      INSERT INTO amenity (
        society_id, type, name_en, name_hi,
        description_en, description_hi,
        rules_en, rules_hi,
        capacity_total, mode, open_hours,
        slot_minutes, min_slots, max_slots, advance_days_max, min_notice_hours,
        max_bookings_per_flat_per_week, max_guests, fee_mode, fee_paise, deposit_paise,
        fee_collection, hold_hours, requires_approval, cancellation_free_hours, active
      ) VALUES (
        soc.id, 'CLUBHOUSE', 'Clubhouse Banquet Hall', 'क्लबहाउस बैंक्वेट हॉल',
        'Spacious air-conditioned banquet hall with seating for up to 100 people, stage, and attached pantry for community events and celebrations.',
        'सामुदायिक कार्यक्रमों और समारोहों के लिए 100 लोगों के बैठने की क्षमता, मंच और संलग्न पेंट्री के साथ विशाल वातानुकूलित बैंक्वेट हॉल।',
        '1. Music strictly off by 10:00 PM.\n2. Catering cleanup is resident responsibility.\n3. Security deposit refunded after inspection.',
        '1. रात 10:00 बजे तक संगीत पूरी तरह बंद होना चाहिए।\n2. खानपान की सफाई निवासी की जिम्मेदारी है।\n3. निरीक्षण के बाद सुरक्षा जमा राशि वापस की जाएगी।',
        100, 'EXCLUSIVE', open_hours_json,
        120, 1, 4, 30, 2,
        2, 100, 'PER_SLOT', 150000, 300000,
        'COLLECT_BEFORE_CONFIRM', 24, FALSE, 24, TRUE
      );
    END IF;

    -- 2. Swimming Pool
    IF NOT EXISTS (SELECT 1 FROM amenity WHERE society_id = soc.id AND type = 'POOL') THEN
      INSERT INTO amenity (
        society_id, type, name_en, name_hi,
        description_en, description_hi,
        rules_en, rules_hi,
        capacity_total, mode, open_hours,
        slot_minutes, min_slots, max_slots, advance_days_max, min_notice_hours,
        max_bookings_per_flat_per_week, max_guests, fee_mode, fee_paise, deposit_paise,
        fee_collection, hold_hours, requires_approval, cancellation_free_hours, active
      ) VALUES (
        soc.id, 'POOL', 'Swimming Pool', 'स्विमिंग पूल',
        'Olympic-size filtered swimming pool with dedicated lap lanes and shallow section for kids.',
        'समर्पित लैप लेन और बच्चों के लिए उथले हिस्से के साथ ओलंपिक आकार का साफ स्विमिंग पूल।',
        '1. Proper nylon swimwear mandatory.\n2. Shower before entering the pool.\n3. Children under 12 must be accompanied by an adult.',
        '1. उचित नायलॉन स्विमवियर अनिवार्य है।\n2. पूल में प्रवेश से पहले स्नान करें।\n3. 12 वर्ष से कम आयु के बच्चों के साथ वयस्क का होना अनिवार्य है।',
        20, 'CAPACITY', open_hours_json,
        60, 1, 2, 7, 1,
        4, 4, 'PER_SLOT', 5000, 0,
        'COLLECT_BEFORE_CONFIRM', 2, FALSE, 12, TRUE
      );
    END IF;

    -- 3. Fitness Center & Gym
    IF NOT EXISTS (SELECT 1 FROM amenity WHERE society_id = soc.id AND type = 'GYM') THEN
      INSERT INTO amenity (
        society_id, type, name_en, name_hi,
        description_en, description_hi,
        rules_en, rules_hi,
        capacity_total, mode, open_hours,
        slot_minutes, min_slots, max_slots, advance_days_max, min_notice_hours,
        max_bookings_per_flat_per_week, max_guests, fee_mode, fee_paise, deposit_paise,
        fee_collection, hold_hours, requires_approval, cancellation_free_hours, active
      ) VALUES (
        soc.id, 'GYM', 'Fitness Center & Gym', 'फिटनेस सेंटर और जिम',
        'Fully equipped gymnasium with cardio machines, free weights, resistance equipment, and yoga stretch area.',
        'कार्डियो मशीन, फ्री वेट, रेजिस्टेंस उपकरण और योग स्ट्रेच क्षेत्र के साथ पूरी तरह सुसज्जित जिम।',
        '1. Clean sports shoes and sweat towel mandatory.\n2. Re-rack all weights after use.\n3. Cardio machines limited to 45 mins during peak hours.',
        '1. साफ स्पोर्ट्स जूते और तौलिया अनिवार्य है।\n2. उपयोग के बाद सभी वजन वापस स्टैंड पर रखें।\n3. व्यस्त समय में कार्डियो मशीन अधिकतम 45 मिनट।',
        25, 'CAPACITY', open_hours_json,
        60, 1, 2, 7, 1,
        7, 0, 'NONE', 0, 0,
        'COLLECT_BEFORE_CONFIRM', 0, FALSE, 0, TRUE
      );
    END IF;

    -- 4. Badminton Court
    IF NOT EXISTS (SELECT 1 FROM amenity WHERE society_id = soc.id AND type = 'COURT') THEN
      INSERT INTO amenity (
        society_id, type, name_en, name_hi,
        description_en, description_hi,
        rules_en, rules_hi,
        capacity_total, mode, open_hours,
        slot_minutes, min_slots, max_slots, advance_days_max, min_notice_hours,
        max_bookings_per_flat_per_week, max_guests, fee_mode, fee_paise, deposit_paise,
        fee_collection, hold_hours, requires_approval, cancellation_free_hours, active
      ) VALUES (
        soc.id, 'COURT', 'Badminton Court', 'बैडमिंटन कोर्ट',
        'Standard indoor wooden court with professional LED lighting and spectator seating.',
        'पेशेवर एलईडी लाइटिंग और दर्शक बैठने की व्यवस्था के साथ मानक इनडोर लकड़ी का कोर्ट।',
        '1. Non-marking gum sole shoes only.\n2. Bring personal racquets and shuttlecocks.\n3. Unclaimed slots released after 10 mins.',
        '1. केवल नॉन-मार्किंग गम सोल जूते ही मान्य हैं।\n2. अपने व्यक्तिगत रैकेट और शटलकॉक साथ लाएं।\n3. 10 मिनट तक उपस्थित न होने पर स्लॉट रद्द कर दिया जाएगा।',
        4, 'EXCLUSIVE', open_hours_json,
        60, 1, 2, 7, 1,
        3, 4, 'PER_SLOT', 10000, 0,
        'COLLECT_BEFORE_CONFIRM', 6, FALSE, 12, TRUE
      );
    END IF;

    -- 5. Party Hall
    IF NOT EXISTS (SELECT 1 FROM amenity WHERE society_id = soc.id AND name_en = 'Party Hall') THEN
      INSERT INTO amenity (
        society_id, type, name_en, name_hi,
        description_en, description_hi,
        rules_en, rules_hi,
        capacity_total, mode, open_hours,
        slot_minutes, min_slots, max_slots, advance_days_max, min_notice_hours,
        max_bookings_per_flat_per_week, max_guests, fee_mode, fee_paise, deposit_paise,
        fee_collection, hold_hours, requires_approval, cancellation_free_hours, active
      ) VALUES (
        soc.id, 'HALL', 'Party Hall', 'पार्टी हॉल',
        'Cozy air-conditioned party hall ideal for birthday parties, anniversaries, and family get-togethers.',
        'जन्मदिन की पार्टियों, वर्षगांठ और पारिवारिक समारोहों के लिए आदर्श आरामदायक वातानुकूलित पार्टी हॉल।',
        '1. Strictly no loud music after 10:00 PM.\n2. Cleaning charges apply if hall is not cleared.\n3. Alcohol strictly subject to local legal license.',
        '1. रात 10:00 बजे के बाद तेज संगीत की सख्त मनाही है।\n2. हॉल साफ न करने पर सफाई शुल्क लागू होगा।\n3. शराब का सेवन केवल वैध कानूनी परमिट के साथ ही मान्य है।',
        80, 'EXCLUSIVE', open_hours_json,
        240, 1, 2, 30, 4,
        1, 80, 'PER_BOOKING', 200000, 500000,
        'COLLECT_BEFORE_CONFIRM', 24, FALSE, 24, TRUE
      );
    END IF;

  END LOOP;
END $$;

-- 3. Add unique index on category (society_id, name_en) to prevent future duplicates
CREATE UNIQUE INDEX IF NOT EXISTS uq_category_society_name_en ON category(society_id, name_en);

-- 4. Ensure RLS policy on slot_counter
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'slot_counter' AND policyname = 'slot_counter_tenant_isolation') THEN
    CREATE POLICY slot_counter_tenant_isolation ON slot_counter
      FOR ALL
      USING (EXISTS (SELECT 1 FROM amenity a WHERE a.id = slot_counter.amenity_id AND check_tenant_access(a.society_id)))
      WITH CHECK (EXISTS (SELECT 1 FROM amenity a WHERE a.id = slot_counter.amenity_id AND check_tenant_access(a.society_id)));
  END IF;
END $$;

