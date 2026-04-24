const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '.env') });

const MONGO_URI = process.env.MONGO_URI;

async function scrapeDatabase() {
    try {
        console.log('📡 Connecting to:', MONGO_URI);
        await mongoose.connect(MONGO_URI);
        
        const db = mongoose.connection.db;
        const collections = await db.listCollections().toArray();
        
        console.log(`🗑️ Found ${collections.length} collections to scrape.`);
        
        for (const col of collections) {
            console.log(`   - Dropping collection: ${col.name}`);
            await db.collection(col.name).drop();
        }
        
        console.log('\n✨ Database "responsive_project" is now clean and empty.');
        process.exit(0);
    } catch (err) {
        console.error('❌ Error scraping database:', err.message);
        process.exit(1);
    }
}

scrapeDatabase();
