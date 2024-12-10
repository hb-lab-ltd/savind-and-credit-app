const db = require('../config/db');

exports.getAllRepayments = async (req, res) => {
    try {
        const [repayments] = await db.query('SELECT * FROM LoanRepayments');
        res.json(repayments);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.getRepaymentsByLoanId = async (req, res) => {
    const { loanId } = req.params;
    try {
        const [repayments] = await db.query(
            'SELECT * FROM LoanRepayments WHERE loan_id = ? ORDER BY due_date',
            [loanId]
        );
        res.json(repayments);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.addRepayment = async (req, res) => {
    const { loan_id, amount, due_date } = req.body;

    if (!loan_id || !amount || amount <= 0 || !due_date) {
        return res.status(400).json({ message: 'Invalid repayment details' });
    }

    try {
        const [result] = await db.query(
            'INSERT INTO LoanRepayments (loan_id, amount, due_date) VALUES (?, ?, ?)',
            [loan_id, amount, due_date]
        );

        res.status(201).json({ message: 'Repayment added successfully', repaymentId: result.insertId });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.markRepaymentPaid = async (req, res) => {
    const { id } = req.params;

    try {
        const [repayment] = await db.query('SELECT * FROM LoanRepayments WHERE repayment_id = ?', [id]);
        if (repayment.length === 0) {
            return res.status(404).json({ message: 'Repayment not found' });
        }

        if (repayment[0].status === 'paid') {
            return res.status(400).json({ message: 'Repayment is already marked as paid' });
        }

        await db.query(
            'UPDATE LoanRepayments SET status = ?, payment_date = CURRENT_TIMESTAMP WHERE repayment_id = ?',
            ['paid', id]
        );

        res.json({ message: 'Repayment marked as paid' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.deleteRepayment = async (req, res) => {
    const { id } = req.params;

    try {
        const [result] = await db.query('DELETE FROM LoanRepayments WHERE repayment_id = ?', [id]);

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Repayment not found' });
        }

        res.json({ message: 'Repayment deleted successfully' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.getAllRepaymentsWithDetails = async (req, res) => {
    try {
        const [repayments] = await db.query(
            `SELECT LoanRepayments.*, Loans.amount AS loan_amount, Loans.repayment_period, 
                    Users.name AS user_name, Users.email AS user_email 
             FROM LoanRepayments
             JOIN Loans ON LoanRepayments.loan_id = Loans.loan_id
             JOIN Users ON Loans.user_id = Users.user_id
             ORDER BY LoanRepayments.due_date`
        );
        res.json(repayments);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.getRepaymentsByLoanIdWithDetails = async (req, res) => {
    const { loanId } = req.params;
    try {
        const [repayments] = await db.query(
            `SELECT LoanRepayments.*, Loans.amount AS loan_amount, Loans.repayment_period, 
                    Users.name AS user_name, Users.email AS user_email 
             FROM LoanRepayments
             JOIN Loans ON LoanRepayments.loan_id = Loans.loan_id
             JOIN Users ON Loans.user_id = Users.user_id
             WHERE LoanRepayments.loan_id = ?
             ORDER BY LoanRepayments.due_date`,
            [loanId]
        );
        res.json(repayments);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};
