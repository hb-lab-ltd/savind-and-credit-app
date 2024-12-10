const db = require('../config/db');

exports.getAllAccounts = async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM Accounts');
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

exports.createAccount = async (req, res) => {
    const { user_id, balance } = req.body;
    try {
        const [result] = await db.query(
            'INSERT INTO Accounts (user_id, balance) VALUES (?, ?)',
            [user_id, balance]
        );
        res.status(201).json({ message: 'Account created', accountId: result.insertId });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};
