const db = require('../config/db');
const { logAction } = require('./adminLogController');
const nodemailer = require('nodemailer');
const xlsx = require('xlsx');
const fs = require('fs');
const path = require('path');

const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
    },
});

// Get all accounts
exports.getAllAccounts = async (req, res) => {
    try {
        const [accounts] = await db.query(`
            SELECT 
                a.*,
                u.*
            FROM 
                Accounts a
            JOIN 
                Users u ON a.user_id = u.user_id
        `);

        res.json(accounts);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};


// Get account by ID
exports.getAccountById = async (req, res) => {
    const { id } = req.params;
    try {
        const [account] = await db.query('SELECT * FROM Accounts WHERE account_id = ?', [id]);
        if (account.length === 0) {
            return res.status(404).json({ message: 'Account not found' });
        }
        res.json(account[0]);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// Create a new account
exports.createAccount = async (req, res) => {
    const admin_id = req.user?.userId;
    const { user_id, balance } = req.body;

    try {
        const [user] = await db.query('SELECT * FROM Users WHERE user_id = ?', [user_id]);
        if (user.length === 0) {
            return res.status(404).json({ message: 'User not found' });
        }

        const [result] = await db.query(
            'INSERT INTO Accounts (user_id, balance) VALUES (?, ?)',
            [user_id, balance || 0]
        );

        await logAction(
            admin_id,
            `Created an account for user_id=${user_id}`,
            'Accounts',
            `Account ID=${result.insertId}, Initial Balance=${balance || 0}`
        );

        res.status(201).json({ message: 'Account created successfully', accountId: result.insertId });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// Update an account
exports.updateAccount = async (req, res) => {
    const admin_id = req.user.userId;
    const { id } = req.params;
    const updates = req.body;

    try {
        const [result] = await db.query('UPDATE Accounts SET ? WHERE account_id = ?', [updates, id]);

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Account not found' });
        }

        await logAction(admin_id, `Updated account_id=${id}`, 'Accounts', `Updated Fields: ${JSON.stringify(updates)}`);

        res.json({ message: 'Account updated successfully' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// Delete an account
exports.deleteAccount = async (req, res) => {
    const admin_id = req.user.userId;
    const { id } = req.params;

    try {
        const [result] = await db.query('DELETE FROM Accounts WHERE account_id = ?', [id]);

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Account not found' });
        }

        await logAction(admin_id, `Deleted account_id=${id}`, 'Accounts', `Account ID=${id} was removed`);

        res.json({ message: 'Account deleted successfully' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

const generateTransactionID = async () => {
    let isUnique = false;
    let transactionNumber;

    while (!isUnique) {
        // Generate a random 9-digit number
        transactionNumber = Math.floor(100000000 + Math.random() * 900000000);

        // Check if the transaction number is unique in the database
        const [existing] = await db.query('SELECT * FROM Transactions WHERE transaction_number = ?', [transactionNumber]);
        if (existing.length === 0) {
            isUnique = true;
        }
    }

    return transactionNumber;
};

// Deposit to an account
exports.depositToAccount = async (req, res) => {
    const admin_id = req.user.userId;
    const { id } = req.params;
    const { amount, description } = req.body;
    const transactionNumber = await generateTransactionID();

    if (!amount || amount <= 0) {
        return res.status(400).json({ message: 'Invalid deposit amount' });
    }

    try {
        const [account] = await db.query('SELECT * FROM Accounts WHERE account_id = ?', [id]);
        if (account.length === 0) {
            return res.status(404).json({ message: 'Account not found' });
        }

        await db.query('UPDATE Accounts SET balance = balance + ? WHERE account_id = ?', [amount, id]);

        await db.query(
            'INSERT INTO Transactions (account_id, transaction_type, amount, description, transaction_number) VALUES (?, ?, ?, ?, ?)',
            [id, 'deposit', amount, description || 'Deposit to account', transactionNumber]
        );

        const [user] = await db.query(`
            SELECT u.email, u.name, a.accountnumber FROM Accounts a
            JOIN Users u ON a.user_id = u.user_id
            WHERE a.account_id = ?
        `, [id]);

        const email = user.length > 0 ? user[0].email : null;
        const userAccount =  user[0].accountnumber;
        if (email) {
            const mailOptions = {
                from: process.env.EMAIL_USER,
                to: email,
                subject: 'Deposit Notification',
                text: `A deposit of ${amount} has been made to your account \nTxid:${transactionNumber}.`,
            };
            await transporter.sendMail(mailOptions);
        }

        await logAction(admin_id, `Deposited ${amount} to ${userAccount} with TX-${transactionNumber}`, 'Transactions', `Description: ${description || 'Deposit'}`);

        res.json({ message: `Deposited ${amount} to account ${id}` });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};


exports.uploadAndDeposit = async (req, res) => {
    const admin_id = req.user.userId;

    if (!req.file) {
        return res.status(400).json({ message: 'No file uploaded' });
    }

    try {
        const filePath = path.join(__dirname, '../uploads', req.file.filename);
        const workbook = xlsx.readFile(filePath);
        const sheetName = workbook.SheetNames[0];
        const data = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName]);

        for (const row of data) {
            const { account_id, amount, description } = row;
            if (!account_id || !amount || amount <= 0) {
                continue; 
            }

            const transactionNumber = await generateTransactionID();

            const [account] = await db.query('SELECT * FROM Accounts WHERE account_id = ?', [account_id]);
            if (account.length === 0) {
                continue; 
            }

            await db.query('UPDATE Accounts SET balance = balance + ? WHERE account_id = ?', [amount, account_id]);
            await db.query(
                'INSERT INTO Transactions (account_id, transaction_type, amount, description, transaction_number) VALUES (?, ?, ?, ?, ?)',
                [account_id, 'deposit', amount, description || 'Batch deposit', transactionNumber]
            );

            const [user] = await db.query(`
                SELECT u.email, a.accountnumber FROM Accounts a
                JOIN Users u ON a.user_id = u.user_id
                WHERE a.account_id = ?
            `, [account_id]);
            const userAccount =  user[0].accountnumber;
            if (user.length > 0) {
                const email = user[0].email;
                
                const mailOptions = {
                    from: process.env.EMAIL_USER,
                    to: email,
                    subject: 'Deposit Notification',
                    text: `A batch deposit of ${amount} has been made to your account.\nTxid: ${transactionNumber}.`,
                };
                await transporter.sendMail(mailOptions);
            }

            await logAction(admin_id, `Deposited ${amount} to account ${userAccount} with TX-${transactionNumber}`, 'Batch Deposit', `Description: ${description || 'Batch Deposit'}`);
        }

        fs.unlinkSync(filePath); 
        res.json({ message: 'Batch deposits completed successfully.' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};



exports.withdrawFromAccount = async (req, res) => {
    const admin_id = req.user.userId;
    const { id } = req.params;
    const { amount, description } = req.body;
    const transactionNumber = await generateTransactionID();

    if (!amount || amount <= 0) {
        return res.status(400).json({ message: 'Invalid withdrawal amount' });
    }

    try {
        const [account] = await db.query('SELECT * FROM Accounts WHERE account_id = ?', [id]);
        if (account.length === 0) {
            return res.status(404).json({ message: 'Account not found' });
        }

        if (account[0].balance < amount) {
            return res.status(400).json({ message: 'Insufficient balance' });
        }

        await db.query('UPDATE Accounts SET balance = balance - ? WHERE account_id = ?', [amount, id]);

        await db.query(
            'INSERT INTO Transactions (account_id, transaction_type, amount, description, transaction_number) VALUES (?, ?, ?, ?, ?)',
            [id, 'withdrawal', amount, description || 'Withdrawal from account', transactionNumber]
        );

        const [user] = await db.query(`
            SELECT u.email u.name, a.accountnumber FROM Accounts a
            JOIN Users u ON a.user_id = u.user_id
            WHERE a.account_id = ?
        `, [id]);

        const email = user.length > 0 ? user[0].email : null;
        const userAccount =  user[0].accountnumber;
        if (email) {
            const mailOptions = {
                from: process.env.EMAIL_USER,
                to: email,
                subject: 'Withdrawal Notification',
                text: `A withdrawal of ${amount} has been made from your account \nTxid:${transactionNumber}.`,
            };
            await transporter.sendMail(mailOptions);
        }

        await logAction(admin_id, `Withdrew ${amount} from ${userAccount} with TX-${transactionNumber}`, 'Transactions', `Description: ${description || 'Withdrawal'}`);

        res.json({ message: `Withdrew ${amount} from account ${id}` });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};
