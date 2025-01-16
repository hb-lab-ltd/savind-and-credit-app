const db = require('../config/db');
const nodemailer = require('nodemailer');
const { logAction } = require('./adminLogController');

const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
    },
});

exports.getAllTransactions = async (req, res) => {
    try {
        const [transactions] = await db.query(` SELECT 
                t.*,
                U.*,
                a.*
            FROM 
                Users u
            JOIN 
                Accounts a ON u.user_id = a.user_id
            JOIN 
                Transactions t ON a.account_id = t.account_id ORDER BY transaction_date DESC`);
        res.json(transactions);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};


exports.getAllUserTransactions = async (req, res) => {
    try {
        const userId = req.user?.userId;
        if (!userId) {
            return res.status(400).json({ error: "User ID is required" });
        }

        const [transactions] = await db.query(`
            SELECT 
                t.*,
                U.*,
                a.*
            FROM 
                Users u
            JOIN 
                Accounts a ON u.user_id = a.user_id
            JOIN 
                Transactions t ON a.account_id = t.account_id
            WHERE 
                u.user_id = ?
            ORDER BY 
                t.transaction_date DESC
        `, [userId]);

        res.json(transactions);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.getTotalUserTransactions = async (req, res) => {
    try {
        const userId = req.user?.userId;
        if (!userId) {
            return res.status(400).json({ error: "User ID is required" });
        }

        const [result] = await db.query(`
            SELECT 
                SUM(t.amount) AS total_transactions
            FROM 
                Users u
            JOIN 
                Accounts a ON u.user_id = a.user_id
            JOIN 
                Transactions t ON a.account_id = t.account_id
            WHERE 
                u.user_id = ?
            AND t.transaction_type = 'deposit'
        `, [userId]);

        const totalTransactions = result[0].total_transactions || 0; 
        res.json({ total_transactions: totalTransactions });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};


exports.getTransactionsByAccountId = async (req, res) => {
    const { accountId } = req.params;
    try {
        const [transactions] = await db.query(
            'SELECT * FROM Transactions WHERE account_id = ? ORDER BY transaction_date DESC',
            [accountId]
        );
        res.json(transactions);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.addTransaction = async (req, res) => {
    const admin_id = req.user?.userId;
    const { account_id, transaction_type, amount, description } = req.body;

    if (!account_id || !transaction_type || !amount || amount <= 0) {
        return res.status(400).json({ message: 'Invalid transaction details' });
    }

    try {
        const [account] = await db.query(`
            SELECT a.account_id, u.email, u.name 
            FROM Accounts a
            JOIN Users u ON a.user_id = u.user_id
            WHERE a.account_id = ?`,
            [account_id]
        );

        if (account.length === 0) {
            return res.status(404).json({ message: 'Account not found' });
        }

        const userEmail = account[0].email;
        const userName =  account[0].email;

        await db.query(
            'INSERT INTO Transactions (account_id, transaction_type, amount, description) VALUES (?, ?, ?, ?)',
            [account_id, transaction_type, amount, description || null]
        );

        if (userEmail) {
            const mailOptions = {
                from: process.env.EMAIL_USER,
                to: userEmail,
                subject: 'Transaction Notification',
                text: `A new ${transaction_type} transaction of amount ${amount} has been logged successfully for your account.`,
            };

            await transporter.sendMail(mailOptions);
        }

        res.status(201).json({ message: 'Transaction logged successfully' });

        await logAction(
            admin_id,
            `A new ${transaction_type} transaction of amount ${amount} has been added to ${account_id} `,
            'Transactions',
            `Transactions ID=${result.insertId}, Ammount=${amount || 0}`
        );

    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.updateTransaction = async (req, res) => {
    const { id } = req.params;
    const { transaction_type, amount, description } = req.body;

    if (!transaction_type && !amount && !description) {
        return res.status(400).json({ message: 'No fields provided to update' });
    }

    try {
        const [transaction] = await db.query('SELECT * FROM Transactions WHERE transaction_id = ?', [id]);
        if (transaction.length === 0) {
            return res.status(404).json({ message: 'Transaction not found' });
        }

        await db.query('UPDATE Transactions SET transaction_type = ?, amount = ?, description = ? WHERE transaction_id = ?', [
            transaction_type || transaction[0].transaction_type,
            amount || transaction[0].amount,
            description || transaction[0].description,
            id,
        ]);

        res.json({ message: 'Transaction updated successfully' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.deleteTransaction = async (req, res) => {
    const { id } = req.params;

    try {
        const [transaction] = await db.query(`
            SELECT t.transaction_id, u.email 
            FROM Transactions t
            JOIN Accounts a ON t.account_id = a.account_id
            JOIN Users u ON a.user_id = u.user_id
            WHERE t.transaction_id = ?`,
            [id]
        );

        if (transaction.length === 0) {
            return res.status(404).json({ message: 'Transaction not found' });
        }

        const userEmail = transaction[0].email;

        await db.query('DELETE FROM Transactions WHERE transaction_id = ?', [id]);

        if (userEmail) {
            const mailOptions = {
                from: process.env.EMAIL_USER,
                to: userEmail,
                subject: 'Transaction Deletion Notification',
                text: `Your transaction with ID ${id} has been deleted.`,
            };

            await transporter.sendMail(mailOptions);
        }

        res.json({ message: 'Transaction deleted successfully' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.getTransactionsByType = async (req, res) => {
    const { type } = req.params;

    if (type !== 'deposit' && type !== 'withdrawal') {
        return res.status(400).json({ message: 'Invalid transaction type' });
    }

    try {
        const [transactions] = await db.query(
            'SELECT * FROM Transactions WHERE transaction_type = ? ORDER BY transaction_date DESC',
            [type]
        );
        res.json(transactions);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.getTotalTransactions = async (req, res) => {
    const { accountId } = req.params;

    try {
        const [result] = await db.query(
            'SELECT COUNT(*) AS total_transactions, SUM(amount) AS total_amount FROM Transactions WHERE account_id = ?',
            [accountId]
        );

        res.json(result[0]);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};
