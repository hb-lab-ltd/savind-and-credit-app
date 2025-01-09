const db = require('../config/db');
const { logAction } = require('./adminLogController');

exports.getAllAccounts = async (req, res) => {
    try {
        const [accounts] = await db.query('SELECT * FROM Accounts');
        res.json(accounts);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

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

        console.log('Account created:', { admin_id, user_id, balance, accountId: result.insertId });

        await logAction(
            admin_id,
            `Created an account for user_id=${user_id}`,
            'Accounts',
            `Account ID=${result.insertId}, Initial Balance=${balance || 0}`
        );

        res.status(201).json({ message: 'Account created successfully', accountId: result.insertId });
    } catch (error) {
        console.error('Failed to create account:', error.stack || error.message);
        res.status(500).json({ error: error.message });
    }
};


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

exports.depositToAccount = async (req, res) => {
    const admin_id = req.user.userId; 
    const { id } = req.params; 
    const { amount, description } = req.body; 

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
            'INSERT INTO Transactions (account_id, transaction_type, amount, description) VALUES (?, ?, ?, ?)',
            [id, 'deposit', amount, description || 'Deposit to account']
        );

        await logAction(admin_id, `Deposited ${amount} to account_id=${id}`, 'Transactions', `Description: ${description || 'Deposit'}`);

        res.json({ message: `Deposited ${amount} to account ${id}` });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};


exports.withdrawFromAccount = async (req, res) => {
    const admin_id = req.user.userId; 
    const { id } = req.params; 
    const { amount, description } = req.body; 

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
            'INSERT INTO Transactions (account_id, transaction_type, amount, description) VALUES (?, ?, ?, ?)',
            [id, 'withdrawal', amount, description || 'Withdrawal from account']
        );

        await logAction(admin_id, `Withdrew ${amount} from account_id=${id}`, 'Transactions', `Description: ${description || 'Withdrawal'}`);

        res.json({ message: `Withdrew ${amount} from account ${id}` });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};