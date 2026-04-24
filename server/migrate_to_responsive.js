const { MongoClient } = require('mongodb');
const path = require('path');
const dotenv = require('dotenv');

// Load .env
dotenv.config({ path: path.join(__dirname, '.env') });

const fullUri = process.env.MONGO_URI;

if (!fullUri) {
    console.error("❌ MONGO_URI not found in .env");
    process.exit(1);
}

// Extract the base URI and source DB name
// Format: mongodb+srv://user:pass@cluster.mongodb.net/dbname?options
const baseUriMatch = fullUri.match(/^(mongodb(?:\+srv)?:\/\/[^/]+)\/([^?]+)(\?.*)?$/);

if (!baseUriMatch) {
    console.error("❌ Could not parse MONGO_URI. Format expected: mongodb+srv://.../dbname?...");
    process.exit(1);
}

const sourceDbName = 'hr_knowledge_copilot';
const targetDbName = 'responsive_project';

async function migrate() {
    const client = new MongoClient(fullUri);
    try {
        await client.connect();
        console.log("📡 Connected to MongoDB Cluster");

        const sourceDb = client.db(sourceDbName);
        const targetDb = client.db(targetDbName);

        console.log(`🔍 Source DB: ${sourceDbName}`);
        console.log(`🎯 Target DB: ${targetDbName}`);

        const collections = await sourceDb.listCollections().toArray();

        if (collections.length === 0) {
            console.log(`⚠️ No collections found in ${sourceDbName}`);
            return;
        }

        for (const collInfo of collections) {
            const name = collInfo.name;
            console.log(`\n📦 Migrating collection: ${name}`);

            const sourceColl = sourceDb.collection(name);
            const data = await sourceColl.find({}).toArray();

            if (data.length > 0) {
                const targetColl = targetDb.collection(name);
                // Clear target collection first to avoid duplicates
                await targetColl.deleteMany({});
                await targetColl.insertMany(data);
                console.log(`✅ Migrated ${data.length} documents.`);
            } else {
                console.log(`ℹ️ Collection is empty, skipping.`);
            }
        }

        console.log('\n✨ Migration successfully completed!');

    } catch (err) {
        console.error("❌ Migration failed:", err);
    } finally {
        await client.close();
    }
}

migrate();
