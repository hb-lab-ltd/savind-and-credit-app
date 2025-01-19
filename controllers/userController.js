const db = require('../config/db'); 
const bcrypt = require('bcrypt'); 
const jwt = require('jsonwebtoken'); 
const nodemailer = require('nodemailer'); 
const crypto = require('crypto');
const { logAction } = require('./adminLogController');
const xlsx = require('xlsx');
const path = require('path');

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

 if (userData.first_time_login) {
    return res.json({
        message: 'OTP confirmed. Please reset your password.',
        firstTimeLogin: true,
        userId: userData.user_id,
        token, 
    });
}

        res.json({ message: 'Login successful', token, role: userData.role });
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

const generateAccountNumber = async () => {
    let isUnique = false;
    let accountNumber;

    while (!isUnique) {
        accountNumber = Math.floor(100000 + Math.random() * 900000);

        const [existing] = await db.query('SELECT * FROM Accounts WHERE accountnumber = ?', [accountNumber]);
        if (existing.length === 0) {
            isUnique = true;
        }
    }

    return accountNumber;
};

exports.registerUser = async (req, res) => {
    const {
        name,
        email,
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

        const defaultPassword = crypto.randomBytes(4).toString('hex'); 
        const hashedPassword = await bcrypt.hash(defaultPassword, 10);

        const [userResult] = await db.query(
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

        const userId = userResult.insertId;

        const accountNumber = await generateAccountNumber();

        const [accountResult] = await db.query(
            'INSERT INTO Accounts (user_id, balance, accountnumber) VALUES (?, ?, ?)',
            [userId, 0, accountNumber] 
        );

        await logAction(
            req.user?.userId,
            `Registered user ${name} and created an account`,
            'Users & Accounts',
            `User ID=${userId}, Account ID=${accountResult.insertId}, Email=${email}, Account Number=${accountNumber}`
        );

        const mailOptions = {
            from: process.env.EMAIL_USER,
            to: email,
            subject: 'Welcome to CEPEDHU - Your Default Password',
            text: `Dear ${name},\n\nYour account has been successfully created. Your account number is: ${accountNumber}.\nYour default password is: ${defaultPassword}\n\nPlease use https://cepedhu.xyz to log in and reset your password immediately.\n\nBest regards,\nThe CEPEDHU WEB DEV Team`,
        };

        await transporter.sendMail(mailOptions);

        res.status(201).json({
            message: 'User registered successfully. Default password and account number sent to email.',
            userId,
            accountId: accountResult.insertId,
            accountNumber,
        });
    } catch (error) {
        console.error('Error registering user:', error.stack || error.message);
        res.status(500).json({ error: error.message });
    }
};


exports.registerUsersFromExcel = async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ message: 'No file uploaded' });
    }

    try {
        // Read the Excel file
        const filePath = path.join(__dirname, '../uploads', req.file.filename);
        const workbook = xlsx.readFile(filePath);
        const sheetName = workbook.SheetNames[0];
        const data = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName]);

        // Process each user in the Excel sheet
        for (const row of data) {
            const {
                name,
                email,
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
            } = row;

            if (!email || !name) {
                continue; // Skip if required fields are missing
            }

            // Check if the user already exists
            const [existingUser] = await db.query('SELECT * FROM Users WHERE email = ?', [email]);
            if (existingUser.length > 0) {
                console.log(`Email already in use: ${email}`);
                continue; // Skip if email is already in use
            }

            // Generate a default password and hash it
            const defaultPassword = crypto.randomBytes(4).toString('hex');
            const hashedPassword = await bcrypt.hash(defaultPassword, 10);

            // Register the user
            const [userResult] = await db.query(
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

            const userId = userResult.insertId;

            const accountNumber = await generateAccountNumber();
            await db.query(
                'INSERT INTO Accounts (user_id, balance, accountnumber) VALUES (?, ?, ?)',
                [userId, 0, accountNumber]
            );

            await logAction(
                req.user?.userId,
                `Batch registered user ${name} and created an account`,
                'Users & Accounts',
                `User ID=${userId}, Email=${email}, Account Number=${accountNumber}`
            );

            const mailOptions = {
                from: process.env.EMAIL_USER,
                to: email,
                subject: 'Welcome to CEPEDHU - Your Default Password',
                text: `Dear ${name},\n\nYour account has been successfully created. Your account number is: ${accountNumber}.\nYour default password is: ${defaultPassword}\n\nPlease use https://cepedhu.xyz to log in and reset your password immediately.\n\nBest regards,\nThe CEPEDHU WEB DEV Team`,
            };

            await transporter.sendMail(mailOptions);
        }

        res.json({ message: 'Batch registration completed successfully.' });
    } catch (error) {
        console.error('Error during batch registration:', error.stack || error.message);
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

exports.resetPassword = async (req, res) => {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
        return res.status(400).json({ message: 'Current password and new password are required.' });
    }

    try {
        const userId = req.user.userId; 

      
        const [user] = await db.query('SELECT email, password_hash, first_time_login FROM Users WHERE user_id = ?', [userId]);
        if (user.length === 0) {
            return res.status(404).json({ message: 'User not found' });
        }

        const userData = user[0];

        const isPasswordValid = await bcrypt.compare(currentPassword, userData.password_hash);
        if (!isPasswordValid) {
            return res.status(401).json({ message: 'Current password is incorrect.' });
        }

        const hashedPassword = await bcrypt.hash(newPassword, 10);

        const [result] = await db.query(
            'UPDATE Users SET password_hash = ?, first_time_login = ? WHERE user_id = ?',
            [hashedPassword, false, userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'User not found.' });
        }

        const mailOptions = {
            from: process.env.EMAIL_USER,
            to: userData.email,
            subject: 'Password Changed Successfully',
            text: `Dear User,\n\nYour password has been changed successfully. If you did not perform this action, please contact our support team immediately.\n\nBest regards,\nThe Team`,
        };

        await transporter.sendMail(mailOptions);

        res.json({ message: 'Password reset successful. You can now log in with your new password.' });
    } catch (error) {
        console.error('Error during password reset:', error);
        res.status(500).json({ error: error.message });
    }
};

