const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config();

const MONGO_URI = process.env.MONGO_URI;

async function checkUsers() {
    try {
        await mongoose.connect(MONGO_URI);
        console.log('✅ Connected to MongoDB:', mongoose.connection.name);

        const users = await mongoose.connection.db.collection('users').find({}).toArray();
        console.log('👥 Total users found:', users.length);

        if (users.length > 0) {
            console.log('First user email:', users[0].email);
            console.log('First user has password hash:', !!users[0].password);
        }

        await mongoose.disconnect();
    } catch (err) {
        console.error('❌ Error checking users:', err.message);
    }
}

checkUsers();
