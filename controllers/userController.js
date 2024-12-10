const db = require('../config/db'); 
const bcrypt = require('bcrypt'); 
const jwt = require('jsonwebtoken'); 
const nodemailer = require('nodemailer'); 

const JWT_SECRET = process.env.JWT_SECRET || 'your_jwt_secret';


const generateOTP = () => Math.floor(100000 + Math.random() * 900000);


const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.EMAIL_USER, 
        pass: process.env.EMAIL_PASS,
    },
});

const sendOTPEmail = async (email, otp) => {
    const mailOptions = {
        from: process.env.EMAIL_USER,
        to: email,
        subject: 'Your Login OTP',
        text: `Your OTP for login is: ${otp}. It is valid for 5 minutes.`,
    };
    await transporter.sendMail(mailOptions);
};

exports.loginUser = async (req, res) => {
    const { emailOrPhone, password } = req.body;

    try {
        const [user] = await db.query(
            'SELECT * FROM Users WHERE email = ? OR telephone = ?',
            [emailOrPhone, emailOrPhone]
        );

        if (user.length === 0) {
            return res.status(404).json({ message: 'User not found' });
        }

        const userData = user[0];

        const isPasswordValid = await bcrypt.compare(password, userData.password_hash);
        if (!isPasswordValid) {
            return res.status(401).json({ message: 'Invalid email/phone or password' });
        }

        const otp = generateOTP();
        const otpExpiry = Date.now() + 5 * 60 * 1000; // 5 minutes validity
        await db.query('UPDATE Users SET otp = ?, otp_expiry = ? WHERE user_id = ?', [otp, otpExpiry, userData.user_id]);

        await sendOTPEmail(userData.email, otp);

        res.json({ message: 'OTP sent to your email. Please confirm to proceed.' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.confirmLogin = async (req, res) => {
    const { emailOrPhone, otp } = req.body;

    if (!emailOrPhone || !otp) {
        return res.status(400).json({ message: 'Email/Phone and OTP are required.' });
    }

    try {
        const [user] = await db.query(
            'SELECT * FROM Users WHERE email = ? OR telephone = ?',
            [emailOrPhone, emailOrPhone]
        );

        if (user.length === 0) {
            return res.status(404).json({ message: 'User not found' });
        }

        const userData = user[0];

        if (userData.otp !== otp || Date.now() > userData.otp_expiry) {
            return res.status(401).json({ message: 'Invalid or expired OTP' });
        }

        await db.query('UPDATE Users SET otp = NULL, otp_expiry = NULL WHERE user_id = ?', [userData.user_id]);
        await db.query('UPDATE Users SET token_version = token_version + 1 WHERE user_id = ?', [userData.user_id]);

 const token = jwt.sign(
     { userId: userData.user_id, role: userData.role, tokenVersion: userData.token_version + 1 },
     JWT_SECRET,
     { expiresIn: '1d' }
 );

        res.json({ message: 'Login successful', token });
    } catch (error) {
        console.error('Error during OTP confirmation:', error);
        res.status(500).json({ error: error.message });
    }
};


exports.getAllUsers = async (req, res) => {
    try {
        const [users] = await db.query('SELECT * FROM Users');
        res.json(users);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.getUserById = async (req, res) => {
    const { id } = req.params;
    try {
        const [user] = await db.query('SELECT * FROM Users WHERE user_id = ?', [id]);
        if (user.length === 0) {
            return res.status(404).json({ message: 'User not found' });
        }
        res.json(user[0]);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.registerUser = async (req, res) => {
    const {
        name,
        email,
        password,
        identification_number,
        date_of_birth,
        place_of_birth,
        residence_place,
        telephone,
        address,
        position,
        place_of_working,
        marital_status,
        spouse_name,
        spouse_id_number,
        spouse_telephone,
        shares,
        monthly_saving,
    } = req.body;

    try {
        const [existingUser] = await db.query('SELECT * FROM Users WHERE email = ?', [email]);
        if (existingUser.length > 0) {
            return res.status(400).json({ message: 'Email already in use' });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const [result] = await db.query(
            `INSERT INTO Users (name, email, password_hash, identification_number, date_of_birth, place_of_birth, 
            residence_place, telephone, address, position, place_of_working, marital_status, spouse_name, 
            spouse_id_number, spouse_telephone, shares, monthly_saving) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                name,
                email,
                hashedPassword,
                identification_number,
                date_of_birth,
                place_of_birth,
                residence_place,
                telephone,
                address,
                position,
                place_of_working,
                marital_status,
                spouse_name,
                spouse_id_number,
                spouse_telephone,
                shares,
                monthly_saving,
            ]
        );

        res.status(201).json({ message: 'User registered successfully', userId: result.insertId });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};


exports.updateUser = async (req, res) => {
    const { id } = req.params;
    const updates = req.body;

    try {
        const [result] = await db.query('UPDATE Users SET ? WHERE user_id = ?', [updates, id]);

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'User not found' });
        }

        res.json({ message: 'User updated successfully' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.deleteUser = async (req, res) => {
    const { id } = req.params;

    try {
        const [result] = await db.query('DELETE FROM Users WHERE user_id = ?', [id]);

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'User not found' });
        }

        res.json({ message: 'User deleted successfully' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};
