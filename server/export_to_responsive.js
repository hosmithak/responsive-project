const { MongoClient } = require('mongodb');
const dotenv = require('dotenv');
const fs = require('fs');
const path = require('path');

dotenv.config();

const MONGO_URI = process.env.MONGO_URI;
const EXPORT_DIR = '/home/hosmitha.kummari/Documents/responsive-project/responsive';

async function exportData() {
    const client = new MongoClient(MONGO_URI);
    try {
        await client.connect();
        console.log('✅ Connected to MongoDB via Native Driver');

        // Find database name from URI or default to responsive
        const dbName = MONGO_URI.split('/').pop().split('?')[0] || 'responsive';
        const db = client.db(dbName);
        console.log('📡 Using Database:', dbName);

        // 1. Export Users
        const users = await db.collection('users').find({}).toArray();
        fs.writeFileSync(
            path.join(EXPORT_DIR, 'logins', 'users.json'),
            JSON.stringify(users.map(u => ({ email: u.email, role: u.role, createdAt: u.createdAt })), null, 2)
        );
        console.log(`📦 Exported ${users.length} users`);

        // 2. Export Q&A Library (Repeated Questions)
        const contents = await db.collection('contents').find({}).toArray();
        fs.writeFileSync(
            path.join(EXPORT_DIR, 'qa_library', 'repeated_questions.json'),
            JSON.stringify(contents, null, 2)
        );
        console.log(`📦 Exported ${contents.length} Q&A items`);

        // 3. Export Documents List
        const documents = await db.collection('documents').find({}).toArray();
        fs.writeFileSync(
            path.join(EXPORT_DIR, 'documents', 'document_list.json'),
            JSON.stringify(documents, null, 2)
        );
        console.log(`📦 Exported ${documents.length} document records`);

        const readmeContent = `# Responsive Data Storage\n\nThis folder contains a fresh export of your project data.\n\n- **logins/**: User account information (emails/roles).\n- **qa_library/**: Your repeated questions and answers (Content Library).\n- **documents/**: Metadata for all uploaded files.\n- **backups/**: JSON dumps for safety.\n`;
        fs.writeFileSync(path.join(EXPORT_DIR, 'README.md'), readmeContent);

        console.log('✨ Data export complete!');
    } catch (err) {
        console.error('❌ Export failed:', err.message);
    } finally {
        await client.close();
    }
}

exportData();
