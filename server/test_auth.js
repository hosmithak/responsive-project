const mongoose = require('mongoose');
const dotenv = require('dotenv');
const bcrypt = require('bcryptjs');

dotenv.config();

const MONGO_URI = process.env.MONGO_URI;

async function testLoginFlow() {
    try {
        await mongoose.connect(MONGO_URI);
        console.log('✅ Connected to MongoDB');

        const User = mongoose.model('User', new mongoose.Schema({
            email: String,
            password: { type: String, required: true }
        }));

        const testEmail = 'test_diag@example.com';
        const testPassword = 'password123';

        // Clean up
        await User.deleteOne({ email: testEmail });

        // Create user
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(testPassword, salt);
        await User.create({ email: testEmail, password: hashedPassword });
        console.log('👤 Created test user');

        // Attempt login simulation
        const foundUser = await User.findOne({ email: testEmail });
        const isMatch = await bcrypt.compare(testPassword, foundUser.password);

        console.log('🔑 Login Simulation Match:', isMatch);

        if (isMatch) {
            console.log('✅ Auth logic is working correctly in isolation');
        } else {
            console.log('❌ Auth logic is FAIL');
        }

        await User.deleteOne({ email: testEmail });
        await mongoose.disconnect();
    } catch (err) {
        console.error('❌ Error testing auth:', err.message);
    }
}

testLoginFlow();
