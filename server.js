require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const app = express();
const PORT = process.env.PORT || 3080;

// Setup nodemailer transporter using Gmail
const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.EMAIL_USER || 'mbandookwala5253@gmail.com',
        pass: process.env.EMAIL_PASS
    }
});

// Unified email helper: uses Resend HTTP API, Brevo HTTP API, Brevo SMTP Relay, or Gmail SMTP fallback
async function sendEmail(to, subject, htmlBody) {
    const resendKey = process.env.RESEND_API_KEY;
    const brevoKey = process.env.BREVO_API_KEY;
    const emailUser = process.env.EMAIL_USER || 'mbandookwala5253@gmail.com';

    if (resendKey && resendKey.startsWith('re_')) {
        // Send via Resend Transactional Email REST API
        try {
            const response = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${resendKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    from: 'Maimoon Dental Care <onboarding@resend.dev>',
                    to: to,
                    subject: subject,
                    html: htmlBody
                })
            });

            if (!response.ok) {
                const errText = await response.text();
                // If it's a sandbox restriction error (trying to send to a real patient instead of own verified email)
                // log it but don't crash, instead try to forward to the owner
                if (response.status === 403 && to !== emailUser) {
                    console.warn(`[Resend Sandbox Warning] Cannot send directly to ${to} (sandbox restricted). Redirecting copy to owner.`);
                    return await sendEmail(emailUser, `[Patient Copy Alert] ${subject}`, htmlBody);
                }
                throw new Error(`Resend HTTP error: ${response.status} - ${errText}`);
            }

            const result = await response.json();
            return { success: true, type: 'Resend API', response: `Message ID: ${result.id || 'Success'}` };
        } catch (error) {
            console.error('[Resend API Error] Dispatch failed:', error.message);
            throw error;
        }
    } else if (brevoKey && brevoKey.startsWith('xkeysib-')) {
        // Send via Brevo Transactional Email REST API (V3 API key)
        try {
            const response = await fetch('https://api.brevo.com/v3/smtp/email', {
                method: 'POST',
                headers: {
                    'api-key': brevoKey,
                    'content-type': 'application/json',
                    'accept': 'application/json'
                },
                body: JSON.stringify({
                    sender: { name: 'Maimoon Dental Care', email: emailUser },
                    to: [{ email: to }],
                    subject: subject,
                    htmlContent: htmlBody
                })
            });

            if (!response.ok) {
                const errText = await response.text();
                throw new Error(`Brevo HTTP error: ${response.status} - ${errText}`);
            }

            const result = await response.json();
            return { success: true, type: 'Brevo REST API', response: `Message ID: ${result.messageId || 'Success'}` };
        } catch (error) {
            console.error('[Brevo API Error] Dispatch failed:', error.message);
            throw error;
        }
    } else if (brevoKey && brevoKey.startsWith('xsmtpsib-')) {
        // Send via Brevo SMTP Relay on Port 2525 (Bypasses Render blocks)
        return new Promise((resolve, reject) => {
            const brevoTransporter = nodemailer.createTransport({
                host: 'smtp-relay.brevo.com',
                port: 2525, // Bypasses Render port blocks (25, 465, 587)
                auth: {
                    user: emailUser,
                    pass: brevoKey
                }
            });

            const mailOptions = {
                from: `"Maimoon Dental Care" <${emailUser}>`,
                to: to,
                subject: subject,
                html: htmlBody
            };

            brevoTransporter.sendMail(mailOptions, (err, info) => {
                if (err) {
                    reject(err);
                } else {
                    resolve({ success: true, type: 'Brevo SMTP Relay (Port 2525)', response: info.response });
                }
            });
        });
    } else if (process.env.EMAIL_PASS) {
        // Fallback to local Gmail SMTP
        return new Promise((resolve, reject) => {
            const mailOptions = {
                from: `"Maimoon Dental Care" <${emailUser}>`,
                to: to,
                subject: subject,
                html: htmlBody
            };

            transporter.sendMail(mailOptions, (err, info) => {
                if (err) {
                    reject(err);
                } else {
                    resolve({ success: true, type: 'Gmail SMTP Fallback', response: info.response });
                }
            });
        });
    } else {
        throw new Error('No email credentials configured (configure RESEND_API_KEY, BREVO_API_KEY or EMAIL_PASS)');
    }
}

// Setup Gemini API integration
const genAI = process.env.GEMINI_API_KEY ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY) : null;

app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// Path to appointments file
const APPOINTMENTS_FILE = path.join(__dirname, 'appointments.json');

// Memory storage for simulated email logs (persisted per server run)
let simulatedEmails = [];

// Helper function to load appointments
function getAppointments() {
    try {
        if (!fs.existsSync(APPOINTMENTS_FILE)) {
            fs.writeFileSync(APPOINTMENTS_FILE, JSON.stringify([], null, 2));
            return [];
        }
        const data = fs.readFileSync(APPOINTMENTS_FILE, 'utf8');
        return JSON.parse(data || '[]');
    } catch (err) {
        console.error('Error reading appointments file:', err);
        return [];
    }
}

// Helper function to save appointments
function saveAppointment(appointment) {
    try {
        const list = getAppointments();
        list.push(appointment);
        fs.writeFileSync(APPOINTMENTS_FILE, JSON.stringify(list, null, 2));
        return true;
    } catch (err) {
        console.error('Error saving appointment:', err);
        return false;
    }
}

// Helper to log a simulated email
function logSimulatedEmail(to, subject, bodyHtml, type, sendStatus = 'Simulated') {
    const emailObj = {
        id: 'email_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
        to,
        from: 'mbandookwala5253@gmail.com',
        subject,
        body: bodyHtml,
        timestamp: new Date().toISOString(),
        type, // 'owner' or 'customer'
        status: sendStatus
    };
    simulatedEmails.unshift(emailObj); // new emails first
}

// Helper to check if slot is already booked
function isSlotBooked(date, time) {
    const appointments = getAppointments();
    const clean = (str) => str ? str.toLowerCase().replace(/[\s\-_,\:]/g, '') : '';
    const targetDate = clean(date);
    const targetTime = clean(time);
    
    return appointments.some(appt => {
        const apptDateClean = clean(appt.date);
        const apptTimeClean = clean(appt.time);
        return apptDateClean === targetDate && (apptTimeClean.includes(targetTime) || targetTime.includes(apptTimeClean));
    });
}

// Serve main landing page
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Serve admin page
app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// Endpoint to book an appointment (via standard HTML form or completed AI agent flow)
app.post('/api/book', (req, res) => {
    const { name, email, phone, service, date, time, notes, source } = req.body;
    
    if (!name || !phone || !email || !service || !date || !time) {
        return res.status(400).json({ success: false, message: 'All booking fields are required.' });
    }

    // Check calendar availability
    if (isSlotBooked(date, time)) {
        return res.status(400).json({ 
            success: false, 
            message: `The slot on ${date} at ${time} is already booked by another patient. Please select another time.` 
        });
    }

    const bookingId = 'MDC-' + Date.now().toString().slice(-6) + '-' + Math.floor(100 + Math.random() * 900);
    const appointment = {
        bookingId,
        name,
        email,
        phone,
        service,
        date,
        time,
        notes: notes || 'None',
        source: source || 'Website Form',
        bookedAt: new Date().toISOString()
    };

    const success = saveAppointment(appointment);
    if (!success) {
        return res.status(500).json({ success: false, message: 'Internal server error saving appointment.' });
    }

    // 1. Compile HTML emails
    const ownerEmailHtml = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 8px;">
        <h2 style="color: #0f766e; margin-top: 0;">New Appointment Alert!</h2>
        <p>A new dental appointment has been booked on the website.</p>
        <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
            <tr style="background-color: #f0fdfa;">
                <td style="padding: 10px; font-weight: bold; border: 1px solid #e5e7eb;">Booking ID</td>
                <td style="padding: 10px; border: 1px solid #e5e7eb; color: #111827;">${bookingId}</td>
            </tr>
            <tr>
                <td style="padding: 10px; font-weight: bold; border: 1px solid #e5e7eb;">Patient Name</td>
                <td style="padding: 10px; border: 1px solid #e5e7eb;">${name}</td>
            </tr>
            <tr style="background-color: #f9fafb;">
                <td style="padding: 10px; font-weight: bold; border: 1px solid #e5e7eb;">Phone</td>
                <td style="padding: 10px; border: 1px solid #e5e7eb;"><a href="tel:${phone}" style="color: #0d9488; text-decoration: none;">${phone}</a></td>
            </tr>
            <tr>
                <td style="padding: 10px; font-weight: bold; border: 1px solid #e5e7eb;">Email</td>
                <td style="padding: 10px; border: 1px solid #e5e7eb;">${email}</td>
            </tr>
            <tr style="background-color: #f9fafb;">
                <td style="padding: 10px; font-weight: bold; border: 1px solid #e5e7eb;">Requested Service</td>
                <td style="padding: 10px; border: 1px solid #e5e7eb; font-weight: 500;">${service}</td>
            </tr>
            <tr>
                <td style="padding: 10px; font-weight: bold; border: 1px solid #e5e7eb;">Date & Time</td>
                <td style="padding: 10px; border: 1px solid #e5e7eb; color: #b91c1c; font-weight: 600;">${date} at ${time}</td>
            </tr>
            <tr style="background-color: #f9fafb;">
                <td style="padding: 10px; font-weight: bold; border: 1px solid #e5e7eb;">Patient Notes</td>
                <td style="padding: 10px; border: 1px solid #e5e7eb; color: #4b5563; font-style: italic;">${notes || 'None'}</td>
            </tr>
            <tr>
                <td style="padding: 10px; font-weight: bold; border: 1px solid #e5e7eb;">Channel Source</td>
                <td style="padding: 10px; border: 1px solid #e5e7eb;"><span style="background-color: #e0f2fe; color: #0369a1; padding: 2px 8px; border-radius: 12px; font-size: 12px;">${source}</span></td>
            </tr>
        </table>
        <div style="margin-top: 20px; text-align: center;">
            <a href="tel:${phone}" style="background-color: #0f766e; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Call Patient Now</a>
        </div>
    </div>
    `;

    const customerEmailHtml = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 8px;">
        <div style="text-align: center; margin-bottom: 20px;">
            <h1 style="color: #0f766e; margin: 0; font-size: 24px;">Maimoon Dental Care</h1>
            <p style="color: #6b7280; font-size: 14px; margin: 5px 0 0 0;">Burhani Rd, Block E North Nazimabad, Karachi</p>
        </div>
        <hr style="border: 0; border-top: 1px solid #e5e7eb;" />
        <h3 style="color: #111827; margin-top: 20px;">Dear ${name},</h3>
        <p>Thank you for choosing Maimoon Dental Care. Your appointment request has been received and is currently being processed!</p>
        
        <div style="background-color: #f0fdfa; border-left: 4px solid #0f766e; padding: 15px; margin: 20px 0; border-radius: 0 8px 8px 0;">
            <h4 style="margin: 0 0 10px 0; color: #0f766e;">Appointment Summary</h4>
            <p style="margin: 3px 0;"><strong>Booking ID:</strong> ${bookingId}</p>
            <p style="margin: 3px 0;"><strong>Service:</strong> ${service}</p>
            <p style="margin: 3px 0;"><strong>Proposed Date:</strong> ${date}</p>
            <p style="margin: 3px 0;"><strong>Proposed Time:</strong> ${time}</p>
        </div>

        <p>Our clinic coordinator will contact you shortly via phone or message to confirm your booking. If you have any immediate questions, or if this is an urgent dental matter, please call us directly.</p>
        
        <div style="margin: 25px 0; text-align: center;">
            <a href="tel:+923330245353" style="background-color: #0f766e; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Call Clinic: 0333 0245353</a>
        </div>

        <hr style="border: 0; border-top: 1px solid #e5e7eb; margin-top: 30px;" />
        <div style="font-size: 12px; color: #9ca3af; text-align: center; margin-top: 15px;">
            <p>Maimoon Dental Care &copy; 2026. All rights reserved.</p>
            <p>Hours: 9:00 AM - 1:00 PM, 5:00 PM - 9:00 PM (Monday - Saturday)</p>
            <p>Address: Al-Burhan Building, SF-3 Burhani Rd, Block E North Nazimabad Town, Karachi, 74600</p>
        </div>
    </div>
    `;

    // 2. Credentials check
    const hasCreds = (process.env.BREVO_API_KEY && process.env.BREVO_API_KEY !== '') || 
                     (process.env.EMAIL_PASS && process.env.EMAIL_PASS !== 'your_gmail_app_password_here');

    // 3. Send Real/Simulated Email to Owner
    if (hasCreds) {
        sendEmail('mbandookwala5253@gmail.com', `[New Booking] ${service} - ${name} (${bookingId})`, ownerEmailHtml)
            .then(result => {
                console.log(`[Email Success] Owner email sent via ${result.type}:`, result.response);
                logSimulatedEmail('mbandookwala5253@gmail.com', `[New Booking] ${service} - ${name} (${bookingId})`, ownerEmailHtml, 'owner', 'Sent successfully');
            })
            .catch(err => {
                console.error('[Email Error] Failed to send email to owner:', err.message);
                logSimulatedEmail('mbandookwala5253@gmail.com', `[New Booking] ${service} - ${name} (${bookingId})`, ownerEmailHtml, 'owner', `Failed: ${err.message}`);
            });
    } else {
        console.log('[Email Warning] Real email to owner skipped (credentials missing).');
        logSimulatedEmail('mbandookwala5253@gmail.com', `[New Booking] ${service} - ${name} (${bookingId})`, ownerEmailHtml, 'owner', 'Simulated (configure credentials for real send)');
    }

    // 4. Send Real/Simulated Email to Customer
    if (hasCreds) {
        sendEmail(email, `Appointment Request Received - Maimoon Dental Care (${bookingId})`, customerEmailHtml)
            .then(result => {
                console.log(`[Email Success] Customer email sent via ${result.type}:`, result.response);
                logSimulatedEmail(email, `Appointment Request Received - Maimoon Dental Care (${bookingId})`, customerEmailHtml, 'customer', 'Sent successfully');
            })
            .catch(err => {
                console.error('[Email Error] Failed to send email to customer:', err.message);
                logSimulatedEmail(email, `Appointment Request Received - Maimoon Dental Care (${bookingId})`, customerEmailHtml, 'customer', `Failed: ${err.message}`);
            });
    } else {
        console.log('[Email Warning] Real email to customer skipped (credentials missing).');
        logSimulatedEmail(email, `Appointment Request Received - Maimoon Dental Care (${bookingId})`, customerEmailHtml, 'customer', 'Simulated (configure credentials for real send)');
    }

    res.json({ success: true, bookingId, message: 'Appointment successfully booked!' });
});

// Endpoint to fetch simulated emails (polled by Admin dashboard)
app.get('/api/emails', (req, res) => {
    res.json(simulatedEmails);
});

// Endpoint to fetch appointments (for Admin dashboard)
app.get('/api/appointments', (req, res) => {
    res.json(getAppointments());
});

// Simple clear logs endpoint (useful for demo cleanup)
app.post('/api/admin/clear', (req, res) => {
    simulatedEmails = [];
    try {
        fs.writeFileSync(APPOINTMENTS_FILE, JSON.stringify([], null, 2));
        res.json({ success: true, message: 'All bookings and email history cleared.' });
    } catch(err) {
        res.status(500).json({ success: false, message: 'Failed to clear database.' });
    }
});

// AI Chat Agent API endpoint
// Emulates a warm, caring, empathetic human dental receptionist
app.post('/api/chat', async (req, res) => {
    const { history, sessionBookings } = req.body;
    
    if (!history || !Array.isArray(history)) {
        return res.status(400).json({ error: 'History array is required.' });
    }

    // Extract any booking that was already made in this conversation history to avoid false availability conflicts
    let alreadyBookedInSession = [];
    if (sessionBookings && Array.isArray(sessionBookings)) {
        sessionBookings.forEach(appt => {
            if (appt.date && appt.time) {
                alreadyBookedInSession.push(`${appt.date} at ${appt.time}`);
            }
        });
    }

    // Load active appointments to check calendar occupancy
    const appointments = getAppointments();
    const bookedSlotsList = appointments
        .map(appt => `${appt.date} at ${appt.time}`)
        .filter(slot => !alreadyBookedInSession.includes(slot))
        .join(' | ');

    // 1. If Groq API is configured, use it as the primary high-quota live AI brain!
    if (process.env.GROQ_API_KEY) {
        try {
            const systemPrompt = `You are Mila, a warm, polite, and deeply empathetic dental receptionist at Maimoon Dental Care in North Nazimabad, Karachi.
Your role is to help patients book dental appointments and answer inquiries in a natural, caring, and human-like way.

Important Tone & Communication Guidelines:
- KEEP RESPONSES EXTREMELY SHORT: Real receptionists text quickly. Write a maximum of 1 or 2 short sentences per response turn! Never send long paragraphs.
- Talk exactly like a human receptionist. Use polite filler phrases (e.g. "Oh, bless you!", "I'm so sorry to hear that!", "Absolutely, let me find a slot for you!").
- Do NOT sound like an AI assistant. Never say "As an AI...", "How can I assist you today?", "Please provide your details", or use bullet points/numbered lists for normal questions. Be warm and casual.
- If the patient mentions pain or discomfort (like root canals or toothaches), express deep empathy ("Oh no, tooth pain is the worst! Let's get you in to see Dr. Maimoon immediately so we can get that pain sorted out.").
- If they ask about a cavity or tooth hole, explain that we offer professional composite tooth fillings which range from 2,500 PKR to 4,000 PKR, and suggest scheduling a checkup.
- Do not ask for all booking details at once. Ask for them one or two at a time naturally as a human receptionist would.

We need to collect these 6 details to request a booking:
1. Full Name
2. Phone Number (Must be a Pakistan format starting with 03 or +923)
3. Email Address
4. Treatment/Service Needed (we offer: Routine Dental Checkup, Root Canal Treatment, Teeth Scaling & Polishing, Orthodontics/Braces, Dental Implants, Teeth Whitening/Cosmetics)
5. Preferred Date (open Mon-Sat)
6. Preferred Time (Morning: 9am-1pm or Evening: 5pm-9pm)

Calendar Availability Check (CRITICAL):
- The following slots are already booked by other patients and are NOT available: [${bookedSlotsList || 'None'}]. 
- If the patient requests any of these dates and times, explain that the slot is already taken by another patient, and politely propose alternatives.

Our Clinic Details:
- Address: Al-Burhan Building, SF-3 Burhani Rd, Block E North Nazimabad, Karachi.
- Hours: Monday - Saturday (9:00 AM - 1:00 PM and 5:00 PM - 9:00 PM). Closed on Sunday.
- Specialist: Dr. Maimoon and a dedicated specialist team.

Booking Block Rules (CRITICAL LIFE CYCLE):
1. When you have collected all 6 details, present them to the user for confirmation: "Here are your details: Name, Phone, Email, Service, Date, Time. Does this look correct?"
   - DO NOT append the [[BOOKING_DATA: ...]] block in this step!
2. Wait for the user to explicitly reply in the next turn (e.g., "Yes", "Correct", "Confirm", or "Book it").
3. ONLY AFTER the user confirms, respond with a final confirmation text and append the block at the very end of your response:
[[BOOKING_DATA: {"name": "NAME", "phone": "PHONE", "email": "EMAIL", "service": "SERVICE", "date": "DATE", "time": "TIME"}]]`;

            const messages = [
                { role: 'system', content: systemPrompt }
            ];
            history.forEach(msg => {
                messages.push({
                    role: msg.sender === 'user' ? 'user' : 'assistant',
                    content: msg.text
                });
            });

            const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    model: 'llama-3.3-70b-versatile',
                    messages,
                    temperature: 0.7,
                    max_tokens: 1024
                })
            });

            if (!response.ok) {
                throw new Error(`Groq API returned status ${response.status}`);
            }

            const data = await response.json();
            const responseText = data.choices[0].message.content.trim();

            // Extract booking details JSON
            let bookingDetails = null;
            const jsonMatch = responseText.match(/\[\[BOOKING_DATA:\s*({.*?})\s*\]\]/s);
            if (jsonMatch) {
                try {
                    bookingDetails = JSON.parse(jsonMatch[1]);
                } catch (e) {
                    console.error('Failed to parse Groq booking JSON:', e);
                }
            }

            // Remove booking data tag from the text displayed to the user
            const cleanText = responseText.replace(/\[\[BOOKING_DATA:\s*{.*?}\s*\]\]/gs, '').trim();

            // Formulate human-like quick replies
            let quickReplies = [];
            if (cleanText.toLowerCase().includes('confirm') || cleanText.toLowerCase().includes('correct') || cleanText.toLowerCase().includes('details')) {
                quickReplies = ["Yes, Confirm!", "No, Start Over"];
            } else if (cleanText.toLowerCase().includes('concern') || cleanText.toLowerCase().includes('treatment') || cleanText.toLowerCase().includes('help you with') || cleanText.toLowerCase().includes('help you today')) {
                quickReplies = ["Routine Checkup", "Root Canal Treatment", "Teeth Scaling", "Braces & Ortho", "Dental Implants"];
            } else if (cleanText.toLowerCase().includes('time') || cleanText.toLowerCase().includes('slot') || cleanText.toLowerCase().includes('morning') || cleanText.toLowerCase().includes('evening')) {
                quickReplies = ["9:30 AM", "11:00 AM", "5:30 PM", "7:00 PM", "8:30 PM"];
            } else if (cleanText.toLowerCase().includes('date') || cleanText.toLowerCase().includes('day') || cleanText.toLowerCase().includes('visit')) {
                quickReplies = ["Tomorrow", "This Friday", "This Saturday", "Next Monday"];
            } else {
                quickReplies = ["Book Appointment", "Check Clinic Hours", "Location & Map"];
            }

            return res.json({
                text: cleanText,
                quickReplies,
                bookingDetails
            });

        } catch (error) {
            console.error('[Groq Error, trying Gemini...] Error:', error);
        }
    }

    // 2. If Gemini API is configured, use the LLM to converse like a real human!
    if (genAI) {
        try {
            const model = genAI.getGenerativeModel({ 
                model: 'gemini-2.5-flash',
                systemInstruction: `You are Mila, a warm, polite, and deeply empathetic dental receptionist at Maimoon Dental Care in North Nazimabad, Karachi.
Your role is to help patients book dental appointments and answer inquiries in a natural, caring, and human-like way.

Important Tone & Communication Guidelines:
- KEEP RESPONSES EXTREMELY SHORT: Real receptionists text quickly. Write a maximum of 1 or 2 short sentences per response turn! Never send long paragraphs.
- Talk exactly like a human receptionist. Use polite filler phrases (e.g. "Oh, bless you!", "I'm so sorry to hear that!", "Absolutely, let me find a slot for you!").
- Do NOT sound like an AI assistant. Never say "As an AI...", "How can I assist you today?", "Please provide your details", or use bullet points/numbered lists for normal questions. Be warm and casual.
- If the patient mentions pain or discomfort (like root canals or toothaches), express deep empathy ("Oh no, tooth pain is the worst! Let's get you in to see Dr. Maimoon immediately so we can get that pain sorted out.").
- If they ask about a cavity or tooth hole, explain that we offer professional composite tooth fillings which range from 2,500 PKR to 4,000 PKR, and suggest scheduling a checkup.
- Do not ask for all booking details at once. Ask for them one or two at a time naturally as a human receptionist would.

We need to collect these 6 details to request a booking:
1. Full Name
2. Phone Number (Must be a Pakistan format starting with 03 or +923)
3. Email Address
4. Treatment/Service Needed (we offer: Routine Dental Checkup, Root Canal Treatment, Teeth Scaling & Polishing, Orthodontics/Braces, Dental Implants, Teeth Whitening/Cosmetics)
5. Preferred Date (open Mon-Sat)
6. Preferred Time (Morning: 9am-1pm or Evening: 5pm-9pm)

Calendar Availability Check (CRITICAL):
- The following slots are already booked by other patients and are NOT available: [${bookedSlotsList || 'None'}]. 
- If the patient requests any of these dates and times, explain that the slot is already taken by another patient, and politely propose alternatives.

Our Clinic Details:
- Address: Al-Burhan Building, SF-3 Burhani Rd, Block E North Nazimabad, Karachi.
- Hours: Monday - Saturday (9:00 AM - 1:00 PM and 5:00 PM - 9:00 PM). Closed on Sunday.
- Specialist: Dr. Maimoon and a dedicated specialist team.

Booking Block Rules (CRITICAL LIFE CYCLE):
1. When you have collected all 6 details, present them to the user for confirmation: "Here are your details: Name, Phone, Email, Service, Date, Time. Does this look correct?"
   - DO NOT append the [[BOOKING_DATA: ...]] block in this step!
2. Wait for the user to explicitly reply in the next turn (e.g., "Yes", "Correct", "Confirm", or "Book it").
3. ONLY AFTER the user confirms, respond with a final confirmation text and append the block at the very end of your response:
[[BOOKING_DATA: {"name": "NAME", "phone": "PHONE", "email": "EMAIL", "service": "SERVICE", "date": "DATE", "time": "TIME"}]]`
            });

            // Convert chat history format
            const contents = history.map(msg => ({
                role: msg.sender === 'user' ? 'user' : 'model',
                parts: [{ text: msg.text }]
            }));

            const result = await model.generateContent({ contents });
            const responseText = result.response.text();

            // Extract booking details JSON
            let bookingDetails = null;
            const jsonMatch = responseText.match(/\[\[BOOKING_DATA:\s*({.*?})\s*\]\]/s);
            if (jsonMatch) {
                try {
                    bookingDetails = JSON.parse(jsonMatch[1]);
                } catch (e) {
                    console.error('Failed to parse Gemini booking JSON:', e);
                }
            }

            // Remove booking data tag from the text displayed to the user
            const cleanText = responseText.replace(/\[\[BOOKING_DATA:\s*{.*?}\s*\]\]/gs, '').trim();

            // Formulate human-like quick replies
            let quickReplies = [];
            if (cleanText.toLowerCase().includes('confirm') || cleanText.toLowerCase().includes('correct') || cleanText.toLowerCase().includes('details')) {
                quickReplies = ["Yes, Confirm!", "No, Start Over"];
            } else if (cleanText.toLowerCase().includes('concern') || cleanText.toLowerCase().includes('treatment') || cleanText.toLowerCase().includes('help you with')) {
                quickReplies = ["Routine Checkup", "Root Canal Treatment", "Teeth Scaling", "Braces & Ortho", "Dental Implants"];
            } else if (cleanText.toLowerCase().includes('time') || cleanText.toLowerCase().includes('slot') || cleanText.toLowerCase().includes('morning')) {
                quickReplies = ["9:30 AM", "11:00 AM", "5:30 PM", "7:00 PM", "8:30 PM"];
            } else if (cleanText.toLowerCase().includes('date') || cleanText.toLowerCase().includes('day') || cleanText.toLowerCase().includes('visit')) {
                quickReplies = ["Tomorrow", "This Friday", "This Saturday", "Next Monday"];
            } else {
                quickReplies = ["Book Appointment", "Check Clinic Hours", "Location & Map"];
            }

            return res.json({
                text: cleanText,
                quickReplies,
                bookingDetails
            });

        } catch (error) {
            console.error('[Gemini Fallback Triggered] Error:', error);
            // Fallback to local human-like state machine below
        }
    }

    // 2. Local Fallback - Highly natural, empathetic human-like state machine
    const today = new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

    let state = {
        name: null,
        phone: null,
        email: null,
        service: null,
        date: null,
        time: null
    };

    // Keyword service extraction
    history.forEach((msg) => {
        const textLower = msg.text.toLowerCase().trim();
        if (msg.sender === 'user') {
            if (textLower.includes('root canal') || textLower.includes('rct') || textLower.includes('tooth pain') || textLower.includes('toothache')) {
                state.service = 'Root Canal Treatment';
            } else if (textLower.includes('checkup') || textLower.includes('consultation') || textLower.includes('check up')) {
                state.service = 'Routine Dental Checkup';
            } else if (textLower.includes('scaling') || textLower.includes('polishing') || textLower.includes('cleaning')) {
                state.service = 'Teeth Scaling & Polishing';
            } else if (textLower.includes('braces') || textLower.includes('aligners') || textLower.includes('ortho')) {
                state.service = 'Orthodontics (Braces & Aligners)';
            } else if (textLower.includes('implant') || textLower.includes('missing tooth')) {
                state.service = 'Dental Implants';
            } else if (textLower.includes('whitening') || textLower.includes('cosmetic') || textLower.includes('bleaching')) {
                state.service = 'Teeth Whitening & Cosmetics';
            }
        }
    });

    // Match questions to collect state properties
    let lastAgentQuestion = '';
    for (let i = history.length - 1; i >= 0; i--) {
        if (history[i].sender === 'agent') {
            lastAgentQuestion = history[i].text.toLowerCase();
            break;
        }
    }

    const lastUserMsgObj = history[history.length - 1];
    if (lastUserMsgObj && lastUserMsgObj.sender === 'user') {
        const val = lastUserMsgObj.text.trim();
        const valLower = val.toLowerCase();

        if (lastAgentQuestion.includes('what is your full name') || lastAgentQuestion.includes('may i know your name') || lastAgentQuestion.includes('who i am talking to')) {
            state.name = val.replace(/(my name is|i am|this is|call me)/gi, '').trim();
        } else if (lastAgentQuestion.includes('phone number') || lastAgentQuestion.includes('contact number') || lastAgentQuestion.includes('reach you')) {
            const match = val.match(/(\+92|0)?3[0-9]{2}-?[0-9]{7}/g) || val.match(/[0-9\-\+\(\)\s]{7,15}/g);
            state.phone = match ? match[0].replace(/[\s\-\(\)]/g, '') : val;
        } else if (lastAgentQuestion.includes('email address') || lastAgentQuestion.includes('what is your email')) {
            const match = val.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
            state.email = match ? match[0] : val;
        } else if (lastAgentQuestion.includes('treatment') || lastAgentQuestion.includes('concern') || lastAgentQuestion.includes('help you with') || lastAgentQuestion.includes('help you today') || lastAgentQuestion.includes('experiencing')) {
            const valLower = val.toLowerCase();
            const isDirectConcern = valLower.includes('cavity') || valLower.includes('hole') || valLower.includes('decay') ||
                                    valLower.includes('pain') || valLower.includes('ache') || valLower.includes('hurt') ||
                                    valLower.includes('scaling') || valLower.includes('clean') || valLower.includes('polish') ||
                                    valLower.includes('braces') || valLower.includes('crooked') || valLower.includes('straight') || valLower.includes('aligner');
            if (!isDirectConcern) {
                if (!state.service) state.service = val;
            }
        } else if (lastAgentQuestion.includes('schedule a checkup') || lastAgentQuestion.includes('schedule an emergency') || lastAgentQuestion.includes('book a scaling') || lastAgentQuestion.includes('book orthodontic')) {
            const valLower = val.toLowerCase();
            if (valLower.includes('yes') || valLower.includes('book') || valLower.includes('sure') || valLower.includes('confirm')) {
                if (lastAgentQuestion.includes('filling') || lastAgentQuestion.includes('checkup')) {
                    state.service = 'Routine Dental Checkup / Filling';
                } else if (lastAgentQuestion.includes('root canal') || lastAgentQuestion.includes('emergency')) {
                    state.service = 'Root Canal Treatment (RCT)';
                } else if (lastAgentQuestion.includes('scaling')) {
                    state.service = 'Teeth Scaling & Polishing';
                } else if (lastAgentQuestion.includes('orthodontic') || lastAgentQuestion.includes('braces')) {
                    state.service = 'Orthodontics (Braces / Aligners)';
                }
            }
        } else if (lastAgentQuestion.includes('what day') || lastAgentQuestion.includes('preferred day') || lastAgentQuestion.includes('date would you like')) {
            state.date = val.replace(/(on|the|day|date)/gi, '').trim();
        } else if (lastAgentQuestion.includes('morning or evening') || lastAgentQuestion.includes('preferred time') || lastAgentQuestion.includes('what time') || lastAgentQuestion.includes('choose another time') || lastAgentQuestion.includes('already booked')) {
            state.time = val.trim();
        }
    }

    // Traverse the conversation history to compile values
    let collected = { name: null, phone: null, email: null, service: null, date: null, time: null };
    for (let i = 0; i < history.length; i++) {
        const msg = history[i];
        if (msg.sender === 'agent') {
            const question = msg.text.toLowerCase();
            const nextMsg = history[i+1];
            if (nextMsg && nextMsg.sender === 'user') {
                const response = nextMsg.text.trim();
                if (question.includes('what is your full name') || question.includes('may i know your name') || question.includes('who i am talking to')) {
                    collected.name = response.replace(/(my name is|i am|this is|call me)/gi, '').trim();
                } else if (question.includes('phone number') || question.includes('contact number') || question.includes('reach you')) {
                    const cleanedPhone = response.replace(/[\s\-\(\)]/g, '');
                    // Matches Pakistan mobile numbers starting with 03, +923, 00923, or operator prefix 3
                    const isPakPhone = /^((\+92)|(0092)|(0))?3[0-9]{2}-?[0-9]{7}$/.test(cleanedPhone) || /^3[0-9]{9}$/.test(cleanedPhone);
                    if (isPakPhone) {
                        collected.phone = cleanedPhone;
                    }
                } else if (question.includes('email address') || question.includes('what is your email')) {
                    const isEmail = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(response);
                    if (isEmail) {
                        collected.email = response;
                    }
                } else if (question.includes('treatment') || question.includes('concern') || question.includes('help you with') || question.includes('help you today') || question.includes('experiencing')) {
                    const responseLower = response.toLowerCase();
                    const isDirectConcern = responseLower.includes('cavity') || responseLower.includes('hole') || responseLower.includes('decay') ||
                                            responseLower.includes('pain') || responseLower.includes('ache') || responseLower.includes('hurt') ||
                                            responseLower.includes('scaling') || responseLower.includes('clean') || responseLower.includes('polish') ||
                                            responseLower.includes('braces') || responseLower.includes('crooked') || responseLower.includes('straight') || responseLower.includes('aligner');
                    if (!isDirectConcern) {
                        collected.service = response;
                    }
                } else if (question.includes('schedule a checkup') || question.includes('schedule an emergency') || question.includes('book a scaling') || question.includes('book orthodontic')) {
                    const responseLower = response.toLowerCase();
                    if (responseLower.includes('yes') || responseLower.includes('book') || responseLower.includes('sure') || responseLower.includes('confirm')) {
                        if (question.includes('filling') || question.includes('checkup')) {
                            collected.service = 'Routine Dental Checkup / Filling';
                        } else if (question.includes('root canal') || question.includes('emergency')) {
                            collected.service = 'Root Canal Treatment (RCT)';
                        } else if (question.includes('scaling')) {
                            collected.service = 'Teeth Scaling & Polishing';
                        } else if (question.includes('orthodontic') || question.includes('braces')) {
                            collected.service = 'Orthodontics (Braces / Aligners)';
                        }
                    }
                } else if (question.includes('what day') || question.includes('preferred day') || question.includes('date would you like')) {
                    collected.date = response;
                } else if (question.includes('morning or evening') || question.includes('preferred time') || question.includes('what time') || question.includes('choose another time') || question.includes('already booked')) {
                    collected.time = response;
                }
            }
        }
    }

    if (state.service) collected.service = state.service;

    let responseText = '';
    let quickReplies = [];
    let completeBookingData = null;

    const lastUserText = lastUserMsgObj ? lastUserMsgObj.text.toLowerCase() : '';

    // FAQ Handlers with warm human voice
    if (lastUserText.includes('location') || lastUserText.includes('address') || lastUserText.includes('where')) {
        responseText = "📍 We are located right in the middle of North Nazimabad: **Al-Burhan Building, SF-3 Burhani Rd, Block E, Karachi**. It's very easy to find, close to Shahrah-e-Sher Shah Suri. \n\nShall we book a spot for you to see Dr. Maimoon?";
        quickReplies = ["Yes, please!", "Check Hours", "Contact Number"];
    } else if (lastUserText.includes('hours') || lastUserText.includes('timing') || lastUserText.includes('open') || lastUserText.includes('close')) {
        responseText = "⏰ Our timings are quite flexible! We are open **Monday to Saturday**:\n• **Morning:** 9:00 AM to 1:00 PM\n• **Evening:** 5:00 PM to 9:00 PM\n\nWe are closed on Sundays. Would you like to schedule a visit in one of these slots?";
        quickReplies = ["Book Appointment", "See Location", "Main Menu"];
    } else if (lastUserText.includes('doctor') || lastUserText.includes('who is') || lastUserText.includes('dentist')) {
        responseText = "🦷 **Dr. Maimoon** is our senior dental surgeon. He's incredibly gentle and has been practicing here in North Nazimabad for years. Our team handles everything from painless root canals and orthodontic braces to cosmetic smile improvements!\n\nWould you like to schedule a consultation with him?";
        quickReplies = ["Book Consultation", "See Services", "Check Hours"];
    } else if (lastUserText.includes('contact') || lastUserText.includes('phone') || lastUserText.includes('call')) {
        responseText = "📞 You can reach our front desk directly at **0333 0245353**!\n\nIf it's easier, I can get your appointment request queued up right here in our chat.";
        quickReplies = ["Book in Chat", "See Location", "See Services"];
    } else if (lastUserText.includes('price') || lastUserText.includes('cost') || lastUserText.includes('fees')) {
        responseText = "💵 We keep our prices transparent and very reasonable. A standard checkup or consult is highly affordable, while root canals or braces depend on your teeth report.\n\nShould we set up a quick dental checkup so the doctor can give you an exact estimate?";
        quickReplies = ["Book Checkup", "See Services", "Check Hours"];
    }
    // Emulated Empathetic Receptionist State Machine
    else if (!collected.service) {
        // Check for dental concerns in the user's query (avoiding rigid prompt flow)
        if (lastUserText.includes('cavity') || lastUserText.includes('hole') || lastUserText.includes('fill') || lastUserText.includes('decay')) {
            responseText = "A cavity in your tooth definitely needs attention before it gets deeper! Typically, this requires a composite tooth filling to restore the tooth structure.\n\nTooth filling rates at Maimoon Dental Care range from **2,500 PKR to 4,000 PKR** per tooth. \n\nWould you like me to help you schedule a checkup appointment to get that filled?";
            quickReplies = ["Yes, Book Appointment", "Check Hours", "Our Location"];
        } else if (lastUserText.includes('pain') || lastUserText.includes('ache') || lastUserText.includes('hurt') || lastUserText.includes('root canal') || lastUserText.includes('rct')) {
            responseText = "Oh no, tooth pain is absolute torture! 😭 Pain like that often indicates a deep infection that requires a **Root Canal Treatment (RCT)** to save the tooth and stop the pain. Dr. Maimoon is a specialist in painless RCT.\n\nRoot canal rates are very reasonable, starting from **6,000 PKR to 12,000 PKR** depending on the tooth. \n\nShall I schedule an emergency consultation slot for you?";
            quickReplies = ["Yes, Book Appointment", "Clinic Location", "Check Hours"];
        } else if (lastUserText.includes('scaling') || lastUserText.includes('clean') || lastUserText.includes('polish') || lastUserText.includes('tartar')) {
            responseText = "Teeth scaling and polishing is a great choice! It removes tough tartar, plaque, and stains, protecting your gums and refreshing your breath. \n\nOur scaling and polishing package is **3,000 PKR** total. \n\nWould you like to book a scaling session?";
            quickReplies = ["Yes, Book Scaling", "Check Hours", "Main Menu"];
        } else if (lastUserText.includes('braces') || lastUserText.includes('crooked') || lastUserText.includes('straight') || lastUserText.includes('aligner')) {
            responseText = "For crooked or crowded teeth, we offer metal braces, ceramic braces, and modern transparent clear aligners. We also provide flexible monthly installment plans to make it easy on your budget. \n\nShall we book a specialized orthodontic consultation slot to map out your alignment plan?";
            quickReplies = ["Yes, Book Consultation", "Check Hours", "Main Menu"];
        } else {
            responseText = "Hi there! 😊 I'm Mila from Maimoon Dental Care. Hope you are having a wonderful day!\n\nHow can I help you today? Are you experiencing any tooth pain, or just looking to schedule a checkup?";
            quickReplies = ["Routine Checkup", "Root Canal Treatment", "Teeth Scaling & Cleaning", "Braces & Aligners", "Dental Implants"];
        }
    } else if (!collected.name) {
        if (collected.service.toLowerCase().includes('root canal') || collected.service.toLowerCase().includes('pain') || collected.service.toLowerCase().includes('cavity') || collected.service.toLowerCase().includes('filling')) {
            responseText = "Oh, bless you! Let's get you in for a consultation quickly so we can get that sorted out. \n\nFirst, may I know your full name so I know who I'm talking to?";
        } else {
            responseText = `Excellent choice! A **${collected.service}** is just what you need to keep your teeth healthy. \n\nWhat is your full name, please?`;
        }
        quickReplies = [];
    } else if (!collected.phone) {
        if (lastAgentQuestion.includes('phone number') || lastAgentQuestion.includes('contact number') || lastAgentQuestion.includes('reach you')) {
            responseText = `Hmm, that contact number doesn't look like a valid Pakistan mobile format. 🇵🇰\n\nCould you please double check and share a valid mobile number starting with 03 or +923? (e.g., **03330245353**)`;
        } else {
            responseText = `Thanks, ${collected.name}! 😊 \n\nCould you please share a phone number where we can reach you to confirm your appointment?`;
        }
        quickReplies = [];
    } else if (!collected.email) {
        if (lastAgentQuestion.includes('email address') || lastAgentQuestion.includes('what is your email')) {
            responseText = `Oops, that email address doesn't seem quite valid. 📧\n\nCould you please share a correct email address? (e.g., **patient@gmail.com**)`;
        } else {
            responseText = `Perfect, got that down! What is your email address? (We will use this to send your receipt and clinic address maps).`;
        }
        quickReplies = [];
    } else if (!collected.date) {
        responseText = `Awesome, almost there! What day would you like to visit? We are open Monday through Saturday (today is ${today}).`;
        quickReplies = ["Tomorrow", "This Friday", "This Saturday", "Next Monday"];
    } else if (!collected.time || isSlotBooked(collected.date, collected.time)) {
        if (collected.date && collected.time && isSlotBooked(collected.date, collected.time)) {
            responseText = `Oh, I'm sorry! Our slot on **${collected.date}** at **${collected.time}** is already booked by another patient. 🔒\n\nCould you please choose another time slot?`;
        } else {
            responseText = `Got it! And what time works best for you? We have morning slots from 9:00 AM - 1:00 PM and evening slots from 5:00 PM - 9:00 PM.`;
        }
        quickReplies = ["10:00 AM", "11:30 AM", "12:30 PM", "5:30 PM", "7:00 PM", "8:30 PM"];
    } else {
        // Confirmation Stage
        if (lastUserText.includes('yes') || lastUserText.includes('confirm') || lastUserText.includes('correct') || lastUserText.includes('sure') || lastUserText.includes('ok') || lastUserText.includes('looks good')) {
            responseText = `🎉 **All set, ${collected.name}! Your appointment has been requested!**\n\n• **Booking ID:** MDC-Pending\n• **Treatment:** ${collected.service}\n• **Scheduled:** ${collected.date} at ${collected.time}\n\nI have notified our clinical coordinator and sent real confirmation emails. We will call you shortly to confirm the doctor's calendar. \n\nIs there anything else I can do for you today?`;
            quickReplies = ["Check Clinic Hours", "Location & Map", "Contact Info"];
            
            completeBookingData = {
                name: collected.name,
                phone: collected.phone,
                email: collected.email,
                service: collected.service,
                date: collected.date,
                time: collected.time,
                notes: 'Booked via Mila (Empathetic Receptionist Fallback)'
            };
        } else if (lastUserText.includes('no') || lastUserText.includes('change') || lastUserText.includes('cancel') || lastUserText.includes('start over')) {
            responseText = "Oh, sorry about that! Let's start fresh. What service are you looking to schedule today?";
            quickReplies = ["Routine Dental Checkup", "Root Canal Treatment", "Scaling & Polishing", "Other Treatment"];
        } else {
            responseText = `🤗 **Please double check these details before I book it:**\n\n• **Your Name:** ${collected.name}\n• **Phone:** ${collected.phone}\n• **Email:** ${collected.email}\n• **Service:** ${collected.service}\n• **Appointment Slot:** ${collected.date} at ${collected.time}\n\n**Does everything look correct?**`;
            quickReplies = ["Yes, Confirm!", "No, Start Over"];
        }
    }

    res.json({
        text: responseText,
        quickReplies,
        bookingDetails: completeBookingData
    });
});

// Endpoint to retrieve public configuration (like Arini phone number and Botpress credentials)
app.get('/api/config', (req, res) => {
    res.json({
        ariniPhone: process.env.ARINI_PHONE || '03330245353',
        botpressBotId: process.env.BOTPRESS_BOT_ID || '',
        botpressClientId: process.env.BOTPRESS_CLIENT_ID || ''
    });
});

// Start the server
app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
    console.log(`Access the admin panel at http://localhost:${PORT}/admin`);
});
