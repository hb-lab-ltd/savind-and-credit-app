const db = require('../config/db');
const { logAction } = require('./adminLogController');

exports.getAllLoans = async (req, res) => {
    try {
        const [loans] = await db.query('SELECT * FROM Loans');
        res.json(loans);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.getLoanById = async (req, res) => {
    const { id } = req.params;
    try {
        const [loan] = await db.query('SELECT * FROM Loans WHERE loan_id = ?', [id]);
        if (loan.length === 0) {
            return res.status(404).json({ message: 'Loan not found' });
        }
        res.json(loan[0]);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.applyForLoan = async (req, res) => {
    const { user_id, amount, repayment_period } = req.body;

    if (!user_id || !amount || amount <= 0 || !repayment_period) {
        return res.status(400).json({ message: 'Invalid loan details' });
    }

    try {
        const [result] = await db.query(
            'INSERT INTO Loans (user_id, amount, repayment_period) VALUES (?, ?, ?)',
            [user_id, amount, repayment_period]
        );

        res.status(201).json({ message: 'Loan application submitted', loanId: result.insertId });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.approveLoan = async (req, res) => {
    const { id } = req.params;
    const admin_id = req.user.userId; 

    try {
        const [loan] = await db.query('SELECT * FROM Loans WHERE loan_id = ?', [id]);
        if (loan.length === 0) {
            return res.status(404).json({ message: 'Loan not found' });
        }

        if (loan[0].status !== 'pending') {
            return res.status(400).json({ message: 'Only pending loans can be approved' });
        }

        await db.query('UPDATE Loans SET status = ? WHERE loan_id = ?', ['approved', id]);

        await logAction(admin_id, `Approved loan_id=${id}`, 'Loans', `Loan approved for user_id=${loan[0].user_id}, Amount=${loan[0].amount}`);

        res.json({ message: 'Loan approved successfully' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.rejectLoan = async (req, res) => {
    const { id } = req.params;
    const admin_id = req.user.userId; 

    try {
        const [loan] = await db.query('SELECT * FROM Loans WHERE loan_id = ?', [id]);
        if (loan.length === 0) {
            return res.status(404).json({ message: 'Loan not found' });
        }

        if (loan[0].status !== 'pending') {
            return res.status(400).json({ message: 'Only pending loans can be rejected' });
        }

        await db.query('UPDATE Loans SET status = ? WHERE loan_id = ?', ['rejected', id]);

        await logAction(admin_id, `Rejected loan_id=${id}`, 'Loans', `Loan rejected for user_id=${loan[0].user_id}, Amount=${loan[0].amount}`);

        res.json({ message: 'Loan rejected successfully' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.deleteLoan = async (req, res) => {
    const { id } = req.params;
    const admin_id = req.user.userId; 
    try {
        const [loan] = await db.query('SELECT * FROM Loans WHERE loan_id = ?', [id]);
        if (loan.length === 0) {
            return res.status(404).json({ message: 'Loan not found' });
        }

        await db.query('DELETE FROM Loans WHERE loan_id = ?', [id]);

        await logAction(admin_id, `Deleted loan_id=${id}`, 'Loans', `Loan deleted for user_id=${loan[0].user_id}, Amount=${loan[0].amount}`);

        res.json({ message: 'Loan deleted successfully' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.getAllLoansWithUserDetails = async (req, res) => {
    try {
        const [loans] = await db.query(
            `SELECT Loans.*, Users.name AS user_name, Users.email AS user_email 
             FROM Loans 
             JOIN Users ON Loans.user_id = Users.user_id 
             ORDER BY Loans.created_at DESC`
        );
        res.json(loans);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.getLoanByIdWithUserDetails = async (req, res) => {
    const { id } = req.params;
    try {
        const [loan] = await db.query(
            `SELECT Loans.*, Users.name AS user_name, Users.email AS user_email 
             FROM Loans 
             JOIN Users ON Loans.user_id = Users.user_id 
             WHERE Loans.loan_id = ?`,
            [id]
        );
        if (loan.length === 0) {
            return res.status(404).json({ message: 'Loan not found' });
        }
        res.json(loan[0]);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.getUserLoansAndRepayments = async (req, res) => {
    const { userId } = req.params;
    try {
        const [loans] = await db.query('SELECT * FROM Loans WHERE user_id = ? ORDER BY created_at DESC', [userId]);

        const loanIds = loans.map(loan => loan.loan_id);
        if (loanIds.length > 0) {
            const [repayments] = await db.query(
                `SELECT * FROM LoanRepayments WHERE loan_id IN (?) ORDER BY due_date`,
                [loanIds]
            );
            return res.json({ loans, repayments });
        }

        res.json({ loans, repayments: [] });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};