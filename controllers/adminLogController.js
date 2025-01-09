const db = require('../config/db');

exports.logAction = async (admin_id, action, affected_table = null, details = null) => {
    try {
        if (!admin_id || !action) {
            throw new Error('Admin ID and action are required for logging');
        }
        console.log('Logging action:', { admin_id, action, affected_table, details });
        await db.query(
            'INSERT INTO AdminLogs (admin_id, action, affected_table, details) VALUES (?, ?, ?, ?)',
            [admin_id, action, affected_table, details]
        );
        console.log('Action logged successfully');
    } catch (error) {
        console.error('Failed to log admin action:', error.stack || error.message);
    }
};

exports.getAllLogs = async (req, res) => {
    try {
        const [logs] = await db.query('SELECT * FROM AdminLogs ORDER BY timestamp DESC');
        res.json(logs);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.getLogsByAdminId = async (req, res) => {
    const { adminId } = req.params;
    try {
        const [logs] = await db.query('SELECT * FROM AdminLogs WHERE admin_id = ? ORDER BY timestamp DESC', [adminId]);
        res.json(logs);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};
