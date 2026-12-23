
// Import Supabase admin client.
// This allows the backend to securely query the database.
const { supabaseAdmin } = require("../config/supabase");

// =====================================================
// GET DELETED TICKETS
// =====================================================
// ADMIN:
// Can view all deleted tickets in their organization.
//
// EMPLOYEE:
// Can view only tickets they originally created.
//
// Supports:
// 1. Pagination
// 2. Search by ticket title
// 3. Filter by ticket type (STORY / TASK)
// 4. Newest deleted tickets first
// =====================================================

const getDeletedTickets = async (req, res) => {
  try {
    // STEP 1: Get authenticated user information.
    const { user_id, organization_id, role } = req.user || {};

    if (!user_id || !organization_id || !role) {
      return res.status(401).json({
        success: false,
        message: "Authenticated user information is missing.",
      });
    }

    // STEP 2: Validate user role.
    if (!["ADMIN", "EMPLOYEE"].includes(role)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to access deleted tickets.",
      });
    }

    // STEP 3: Get query parameters.
    const {
      page = "1",
      limit = "10",
      search = "",
      ticket_type = "",
    } = req.query;

    // STEP 4: Validate pagination.
    const pageNumber = Number(page);
    const pageLimit = Number(limit);

    if (
      !Number.isInteger(pageNumber) ||
      pageNumber < 1 ||
      !Number.isInteger(pageLimit) ||
      pageLimit < 1 ||
      pageLimit > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid pagination parameters.",
      });
    }

    // STEP 5: Validate search parameter.
    if (typeof search !== "string" || search.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Invalid search parameter.",
      });
    }

    // STEP 6: Validate ticket type.
    if (typeof ticket_type !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid ticket type.",
      });
    }

    const normalizedType = ticket_type.trim().toUpperCase();

    if (
      normalizedType &&
      !["STORY", "TASK"].includes(normalizedType)
    ) {
      return res.status(400).json({
        success: false,
        message: "Ticket type must be STORY or TASK.",
      });
    }

    // STEP 7: Calculate pagination range.
    const from = (pageNumber - 1) * pageLimit;
    const to = from + pageLimit - 1;

    // STEP 8: Build the deleted-ticket query.
    const selectedColumns = `
      ticket_id,
      project_id,
      title,
      description,
      ticket_type,
      status_id,
      priority_id,
      created_by,
      assigned_to,
      parent_ticket_id,
      due_date,
      created_at,
      updated_at,
      deleted_at,
      deleted_by
    `;

    let query = supabaseAdmin
      .from("tickets")
      .select(selectedColumns, { count: "exact" })
      .eq("organization_id", organization_id)
      .not("deleted_at", "is", null);

    // STEP 9: Apply role-based visibility.
    if (role === "EMPLOYEE") {
      // Employees can see only tickets they created.
      // Assignment and deletion ownership do not grant visibility.
      query = query.eq("created_by", user_id);
    }

    // STEP 10: Apply ticket type filter.
    if (normalizedType) {
      query = query.eq("ticket_type", normalizedType);
    }

    // STEP 11: Apply title search.
    const searchTerm = search.trim();

    if (searchTerm) {
      query = query.ilike("title", `%${searchTerm}%`);
    }

    // STEP 12: Apply sorting and pagination.
    query = query
      .order("deleted_at", { ascending: false })
      .range(from, to);

    // STEP 13: Execute the query.
    const {
      data: deletedTickets,
      error: ticketsError,
      count,
    } = await query;

    if (ticketsError) {
      throw ticketsError;
    }

    // STEP 14: Calculate total pages.
    const totalRecords = count || 0;
    const totalPages = Math.ceil(totalRecords / pageLimit);

    // STEP 15: Return the response.
    return res.status(200).json({
      success: true,
      message: "Deleted tickets fetched successfully.",

      data: deletedTickets || [],

      pagination: {
        page: pageNumber,
        limit: pageLimit,
        total: totalRecords,
        totalPages,
        hasNextPage: pageNumber < totalPages,
        hasPreviousPage: pageNumber > 1,
      },
    });

  } catch (error) {
    console.error("Get deleted tickets error:", error);

    return res.status(500).json({
      success: false,
      message: "An unexpected error occurred while fetching deleted tickets.",
    });
  }
};


// -------------------------------------------------------------
// RESTORE DELETED TICKET
// ADMIN: Can restore any deleted ticket in their organization.
// EMPLOYEE: Can restore only tickets they originally created.
// -------------------------------------------------------------

const restoreDeletedTicket = async (req, res) => {
  try {
    const { user_id, organization_id, role } = req.user || {};
    const { ticketId } = req.params;

    // 1. Validate authenticated user.
    if (!user_id || !organization_id || !role) {
      return res.status(401).json({
        success: false,
        message: "Authenticated user information is missing.",
      });
    }

    if (!["ADMIN", "EMPLOYEE"].includes(role)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to restore tickets.",
      });
    }

    // 2. Validate ticket UUID.
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (!ticketId || !uuidRegex.test(ticketId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid ticket ID.",
      });
    }

    // 3. Find the deleted ticket in the user's organization.
    const {
      data: ticket,
      error: ticketError,
    } = await supabaseAdmin
      .from("tickets")
      .select(`
        ticket_id,
        title,
        ticket_type,
        organization_id,
        project_id,
        parent_ticket_id,
        created_by,
        assigned_to,
        deleted_at,
        deleted_by
      `)
      .eq("ticket_id", ticketId)
      .eq("organization_id", organization_id)
      .not("deleted_at", "is", null)
      .maybeSingle();

    if (ticketError) throw ticketError;

    if (!ticket) {
      return res.status(404).json({
        success: false,
        message: "Deleted ticket not found.",
      });
    }

    // 4. Employee can restore only tickets they created.
    if (role === "EMPLOYEE" && ticket.created_by !== user_id) {
      return res.status(403).json({
        success: false,
        message: "You can restore only tickets you originally created.",
      });
    }

    // 5. If this is a child Task, its parent Story must be active.
    if (ticket.ticket_type === "TASK" && ticket.parent_ticket_id) {
      const {
        data: parentStory,
        error: parentError,
      } = await supabaseAdmin
        .from("tickets")
        .select("ticket_id, ticket_type")
        .eq("ticket_id", ticket.parent_ticket_id)
        .eq("organization_id", organization_id)
        .is("deleted_at", null)
        .maybeSingle();

      if (parentError) throw parentError;

      if (!parentStory || parentStory.ticket_type !== "STORY") {
        return res.status(400).json({
          success: false,
          message:
            "Cannot restore this Task because its parent Story is deleted or unavailable. Restore the parent Story first.",
        });
      }
    }

    // 6. Restore the ticket.
    const restoredAt = new Date().toISOString();

    const {
      data: restoredTicket,
      error: restoreError,
    } = await supabaseAdmin
      .from("tickets")
      .update({
        deleted_at: null,
        deleted_by: null,
        updated_at: restoredAt,
      })
      .eq("ticket_id", ticketId)
      .eq("organization_id", organization_id)
      .not("deleted_at", "is", null)
      .select(`
        ticket_id,
        title,
        ticket_type,
        project_id,
        parent_ticket_id,
        created_by,
        assigned_to,
        deleted_at,
        deleted_by,
        updated_at
      `)
      .maybeSingle();

    if (restoreError) throw restoreError;

    // Another request may have restored the ticket already.
    if (!restoredTicket) {
      return res.status(409).json({
        success: false,
        message: "This ticket has already been restored.",
      });
    }

    // 7. Record the restore activity.
    const { error: activityError } = await supabaseAdmin
      .from("ticket_activities")
      .insert({
        ticket_id: ticket.ticket_id,
        organization_id,
        user_id,
        activity_type: "TICKET_RESTORED",
        description: `Ticket "${ticket.title}" was restored.`,
        metadata: {
          ticket_type: ticket.ticket_type,
          previous_deleted_at: ticket.deleted_at,
          previous_deleted_by: ticket.deleted_by,
          restored_at: restoredAt,
          restored_by: user_id,
        },
      });

    // Activity failure should not undo a successful restore.
    if (activityError) {
      console.error("Ticket restore activity error:", activityError);
    }

    return res.status(200).json({
      success: true,
      message: "Ticket restored successfully.",
      data: restoredTicket,
    });
  } catch (error) {
    console.error("Restore deleted ticket error:", error);

    return res.status(500).json({
      success: false,
      message: "An unexpected error occurred while restoring the ticket.",
    });
  }
};


// -------------------------------------------------------------
// PERMANENTLY DELETE TICKET
// ADMIN ONLY.
// Calls PostgreSQL function to archive and permanently delete
// the ticket and all its associated comments, activities,
// and history in one transaction.
// -------------------------------------------------------------

const permanentlyDeleteTicket = async (req, res) => {
  try {
    const { user_id, organization_id, role } = req.user || {};
    const { ticketId } = req.params;

    // 1. Validate authenticated user.
    if (!user_id || !organization_id || !role) {
      return res.status(401).json({
        success: false,
        message: "Authenticated user information is missing.",
      });
    }

    // 2. Only ADMIN can permanently delete tickets.
    if (role !== "ADMIN") {
      return res.status(403).json({
        success: false,
        message: "Only ADMIN can permanently delete tickets.",
      });
    }

    // 3. Validate ticket UUID.
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (!ticketId || !uuidRegex.test(ticketId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid ticket ID.",
      });
    }

    // 4. Call PostgreSQL transactional function.
    const { data, error } = await supabaseAdmin.rpc(
      "permanently_delete_ticket",
      {
        p_ticket_id: ticketId,
        p_organization_id: organization_id,
        p_admin_user_id: user_id,
      }
    );

    if (error) {
      console.error("Permanent ticket deletion database error:", error);

      // Ticket not found or not in Recycle Bin.
      if (error.message?.includes("Deleted ticket not found")) {
        return res.status(404).json({
          success: false,
          message: "Deleted ticket not found.",
        });
      }

      // Story still has Tasks.
      if (error.message?.includes("Tasks still reference it")) {
        return res.status(409).json({
          success: false,
          message:
            "Cannot permanently delete this Story because Tasks still reference it. Permanently delete its Tasks first.",
        });
      }

      // Database-level authorization check.
      if (error.message?.includes("Only organization ADMINs")) {
        return res.status(403).json({
          success: false,
          message: "Only organization ADMIN can permanently delete tickets.",
        });
      }

      throw error;
    }

    // 5. Return successful response.
    return res.status(200).json({
      success: true,
      message: "Ticket permanently deleted and archived successfully.",
      data,
    });

  } catch (error) {
    console.error("Permanent delete ticket error:", error);

    return res.status(500).json({
      success: false,
      message:
        "An unexpected error occurred while permanently deleting the ticket.",
    });
  }
};



// Export controller functions.
module.exports = {
  getDeletedTickets,
  restoreDeletedTicket,
  permanentlyDeleteTicket,
};