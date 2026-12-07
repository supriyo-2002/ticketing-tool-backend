
const { supabaseAdmin } = require("../config/supabase");

// GET ALL TICKET STATUSES
// Retrieves all statuses in the correct Kanban board order.
const getStatuses = async (req, res) => {
    try {
        const { data, error } = await supabaseAdmin
            .from("statuses")
            .select("status_id, name, position")
            .order("position", { ascending: true });

        // Handle database errors.
        if (error) {
            console.error("Fetch statuses error:", error);

            return res.status(500).json({
                success: false,
                message: "Failed to fetch statuses.",
            });
        }

        // Return statuses in their configured display order.
        return res.status(200).json({
            success: true,
            message: "Statuses retrieved successfully.",
            count: data.length,
            data,
        });

    } catch (error) {
        console.error("Get statuses error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error.",
        });
    }
};

// Export controller.
module.exports = {
    getStatuses,
};
