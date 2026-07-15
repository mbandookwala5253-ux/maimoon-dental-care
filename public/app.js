// Mobile Menu Toggle
const menuToggle = document.getElementById('menuToggle');
const navMenu = document.getElementById('navMenu');

if (menuToggle && navMenu) {
    menuToggle.addEventListener('click', () => {
        navMenu.classList.toggle('open');
        const icon = menuToggle.querySelector('i');
        if (navMenu.classList.contains('open')) {
            icon.className = 'fa-solid fa-xmark';
        } else {
            icon.className = 'fa-solid fa-bars';
        }
    });

    // Close menu when a link is clicked
    const navLinks = document.querySelectorAll('.nav-link');
    navLinks.forEach(link => {
        link.addEventListener('click', () => {
            navMenu.classList.remove('open');
            menuToggle.querySelector('i').className = 'fa-solid fa-bars';
            
            // Set active class
            navLinks.forEach(l => l.classList.remove('active'));
            link.classList.add('active');
        });
    });
}

// Active Nav Link on Scroll
window.addEventListener('scroll', () => {
    const sections = document.querySelectorAll('section');
    const navLinks = document.querySelectorAll('.nav-link');
    
    let current = '';
    
    sections.forEach(section => {
        const sectionTop = section.offsetTop;
        const sectionHeight = section.clientHeight;
        if (pageYOffset >= (sectionTop - 120)) {
            current = section.getAttribute('id');
        }
    });

    navLinks.forEach(link => {
        link.classList.remove('active');
        if (link.getAttribute('href').slice(1) === current) {
            link.classList.add('active');
        }
    });
});

// Reviews Slider / Carousel
let currentSlide = 0;
const reviewCards = document.querySelectorAll('.review-card');
const dots = document.querySelectorAll('.dot');

function showSlide(index) {
    if (reviewCards.length === 0) return;
    
    dots.forEach(dot => dot.classList.remove('active'));
    currentSlide = (index + reviewCards.length) % reviewCards.length;
    dots[currentSlide].classList.add('active');
    
    reviewCards.forEach((card, idx) => {
        card.classList.remove('active');
        
        let offset = idx - currentSlide;
        if (offset < 0) offset += reviewCards.length;
        
        if (offset === 0) {
            card.classList.add('active');
            card.style.transform = 'perspective(1000px) translate3d(0, 0, 0) scale(1) rotateX(0deg)';
            card.style.opacity = '1';
            card.style.zIndex = '3';
        } else if (offset === 1) {
            card.style.transform = 'perspective(1000px) translate3d(0, 20px, -70px) scale(0.94) rotateX(-2deg)';
            card.style.opacity = '0.8';
            card.style.zIndex = '2';
        } else if (offset === 2) {
            card.style.transform = 'perspective(1000px) translate3d(0, 40px, -140px) scale(0.88) rotateX(-4deg)';
            card.style.opacity = '0.4';
            card.style.zIndex = '1';
        } else {
            card.style.transform = 'perspective(1000px) translate3d(0, 60px, -210px) scale(0.82) rotateX(-6deg)';
            card.style.opacity = '0';
            card.style.zIndex = '0';
        }
    });
}

function setSlide(index) {
    showSlide(index);
}

// Auto transition slides every 5 seconds
let slideInterval = setInterval(() => {
    showSlide(currentSlide + 1);
}, 5000);

// Pause interval on hover
const reviewsCarousel = document.getElementById('reviewsCarousel');
if (reviewsCarousel) {
    reviewsCarousel.addEventListener('mouseenter', () => clearInterval(slideInterval));
    reviewsCarousel.addEventListener('mouseleave', () => {
        slideInterval = setInterval(() => {
            showSlide(currentSlide + 1);
        }, 5000);
    });
}

// Set Minimum Date for Booking Form (Today)
const formDate = document.getElementById('formDate');
if (formDate) {
    const today = new Date();
    const yyyy = today.getFullYear();
    let mm = today.getMonth() + 1;
    let dd = today.getDate();
    
    if (mm < 10) mm = '0' + mm;
    if (dd < 10) dd = '0' + dd;
    
    formDate.min = `${yyyy}-${mm}-${dd}`;
}

// Booking Form Submission Handler
const bookingForm = document.getElementById('bookingForm');
const formSuccessAlert = document.getElementById('formSuccessAlert');
const successBookingId = document.getElementById('successBookingId');

if (bookingForm) {
    bookingForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const submitBtn = document.getElementById('submitFormBtn');
        const originalText = submitBtn.innerHTML;
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Processing Request...';

        const formData = new FormData(bookingForm);
        const bookingData = {
            name: formData.get('name'),
            phone: formData.get('phone'),
            email: formData.get('email'),
            service: formData.get('service'),
            date: formData.get('date'),
            time: formData.get('time'),
            notes: formData.get('notes'),
            source: 'Website Form'
        };

        try {
            const response = await fetch('/api/book', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(bookingData)
            });

            const result = await response.json();
            
            if (result.success) {
                // Show Success Message
                bookingForm.style.display = 'none';
                formSuccessAlert.style.display = 'block';
                successBookingId.textContent = result.bookingId;
                
                // Scroll to contact section to show success screen
                document.getElementById('contact').scrollIntoView({ behavior: 'smooth' });
            } else {
                alert('Booking Error: ' + (result.message || 'Please check your inputs and try again.'));
            }
        } catch (error) {
            console.error('Error submitting form:', error);
            alert('Failed to connect to the server. Please try calling 0333 0245353.');
        } finally {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalText;
        }
    });
}

// Reset Form function
function resetBookingForm() {
    if (bookingForm && formSuccessAlert) {
        bookingForm.reset();
        bookingForm.style.display = 'flex';
        formSuccessAlert.style.display = 'none';
    }
}

// Initialize 3D Parallax Tilt programmatically
if (typeof VanillaTilt !== 'undefined') {
    VanillaTilt.init(document.querySelectorAll(".service-card-front, .hero-dental-card, .review-card, .contact-form-container"), {
        max: 8,
        speed: 350,
        glare: true,
        "max-glare": 0.2,
        perspective: 1100,
        scale: 1.01
    });
}

// --------------------------------------------------------------------------
// 1. Dynamic Interactive Constellation Particles Background
// --------------------------------------------------------------------------
const pCanvas = document.getElementById('hero-particles');
if (pCanvas) {
    const ctx = pCanvas.getContext('2d');
    let particlesArray = [];
    let mouse = { x: null, y: null, radius: 140 };

    function resizeCanvas() {
        const rect = pCanvas.parentElement.getBoundingClientRect();
        pCanvas.width = rect.width;
        pCanvas.height = rect.height;
    }
    resizeCanvas();
    window.addEventListener('resize', () => {
        resizeCanvas();
        initParticles();
    });

    pCanvas.parentElement.addEventListener('mousemove', (e) => {
        const rect = pCanvas.getBoundingClientRect();
        mouse.x = e.clientX - rect.left;
        mouse.y = e.clientY - rect.top;
    });

    pCanvas.parentElement.addEventListener('mouseleave', () => {
        mouse.x = null;
        mouse.y = null;
    });

    class Particle {
        constructor() {
            this.x = Math.random() * pCanvas.width;
            this.y = Math.random() * pCanvas.height;
            this.size = Math.random() * 2.5 + 1;
            this.speedX = Math.random() * 1.0 - 0.5;
            this.speedY = Math.random() * 1.0 - 0.5;
            this.color = 'rgba(45, 212, 191, 0.4)'; // Neon teal
        }
        update() {
            this.x += this.speedX;
            this.y += this.speedY;

            if (this.x < 0 || this.x > pCanvas.width) this.speedX *= -1;
            if (this.y < 0 || this.y > pCanvas.height) this.speedY *= -1;

            if (mouse.x && mouse.y) {
                let dx = mouse.x - this.x;
                let dy = mouse.y - this.y;
                let distance = Math.sqrt(dx * dx + dy * dy);
                if (distance < mouse.radius) {
                    const force = (mouse.radius - distance) / mouse.radius;
                    this.x -= dx * force * 0.02;
                    this.y -= dy * force * 0.02;
                }
            }
        }
        draw() {
            ctx.fillStyle = this.color;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    function initParticles() {
        particlesArray = [];
        const count = Math.floor((pCanvas.width * pCanvas.height) / 10000);
        for (let i = 0; i < count; i++) {
            particlesArray.push(new Particle());
        }
    }
    initParticles();

    function connectParticles() {
        for (let a = 0; a < particlesArray.length; a++) {
            for (let b = a; b < particlesArray.length; b++) {
                let dx = particlesArray[a].x - particlesArray[b].x;
                let dy = particlesArray[a].y - particlesArray[b].y;
                let distance = Math.sqrt(dx * dx + dy * dy);

                if (distance < 110) {
                    let opacity = 1 - (distance / 110);
                    ctx.strokeStyle = `rgba(45, 212, 191, ${opacity * 0.2})`;
                    ctx.lineWidth = 0.8;
                    ctx.beginPath();
                    ctx.moveTo(particlesArray[a].x, particlesArray[a].y);
                    ctx.lineTo(particlesArray[b].x, particlesArray[b].y);
                    ctx.stroke();
                }
            }
        }
    }

    function animateParticles() {
        ctx.clearRect(0, 0, pCanvas.width, pCanvas.height);
        for (let i = 0; i < particlesArray.length; i++) {
            particlesArray[i].update();
            particlesArray[i].draw();
        }
        connectParticles();
        requestAnimationFrame(animateParticles);
    }
    animateParticles();
}

// --------------------------------------------------------------------------
// 2. Custom Liquid Blob Cursor Tracking & Hover States
// --------------------------------------------------------------------------
const cursor = document.querySelector('.custom-cursor');
const cursorDot = document.querySelector('.custom-cursor-dot');
if (cursor && cursorDot) {
    document.addEventListener('mousemove', (e) => {
        cursor.style.left = e.clientX + 'px';
        cursor.style.top = e.clientY + 'px';
        cursorDot.style.left = e.clientX + 'px';
        cursorDot.style.top = e.clientY + 'px';
    });

    document.addEventListener('mousedown', () => {
        cursor.style.width = '30px';
        cursor.style.height = '30px';
        cursor.style.backgroundColor = 'rgba(20, 184, 166, 0.25)';
    });

    document.addEventListener('mouseup', () => {
        cursor.style.width = '40px';
        cursor.style.height = '40px';
        cursor.style.backgroundColor = 'transparent';
    });

    // Hover state over interactive objects
    function bindCursorHovers() {
        const clickables = document.querySelectorAll('a, button, select, input, textarea, .chat-toggle, .quick-reply-btn, .slider-button');
        clickables.forEach(item => {
            item.addEventListener('mouseenter', () => {
                cursor.classList.add('hovered');
            });
            item.addEventListener('mouseleave', () => {
                cursor.classList.remove('hovered');
            });
        });
    }
    bindCursorHovers();
    // Re-bind occasionally when DOM changes
    setInterval(bindCursorHovers, 2000);
}

// --------------------------------------------------------------------------
// 3. 3D Scroll Reveal Animation Configuration
// --------------------------------------------------------------------------
const revealElements = document.querySelectorAll(
    '.service-card, .review-card, .section-header, .about-text, .about-ph-box, .gallery-section, .why-us-grid'
);
revealElements.forEach(el => el.classList.add('reveal-3d'));

function handleScrollReveal() {
    revealElements.forEach(el => {
        const rect = el.getBoundingClientRect();
        const elementTop = rect.top;
        const windowHeight = window.innerHeight;
        if (elementTop < windowHeight * 0.88) {
            el.classList.add('active');
        }
    });
}
window.addEventListener('scroll', handleScrollReveal);
document.addEventListener('DOMContentLoaded', handleScrollReveal);
handleScrollReveal(); // Trigger initially

// --------------------------------------------------------------------------
// 4. Lenis Smooth Inertial Scrolling & Dynamic Parallax
// --------------------------------------------------------------------------
let lenisInstance = null;
if (typeof Lenis !== 'undefined') {
    lenisInstance = new Lenis({
        duration: 1.1,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)), // Smooth exponential ease
        direction: 'vertical',
        gestureDirection: 'vertical',
        smooth: true,
        mouseMultiplier: 0.95,
        smoothTouch: false,
        infinite: false
    });

    function raf(time) {
        lenisInstance.raf(time);
        requestAnimationFrame(raf);
    }
    requestAnimationFrame(raf);
}

// Hook Scroll Reveal and Progress tracking into scroll activity
const progressBar = document.querySelector('.scroll-progress');
const card1 = document.querySelector('.hero-dental-card:not(.alt-card)');
const card2 = document.querySelector('.hero-dental-card.alt-card');
const scrollCards = document.querySelectorAll('.service-card-front, .review-card');

// Mark card hovers to avoid clash with scroll warping
scrollCards.forEach(card => {
    card.addEventListener('mouseenter', () => card.classList.add('hovered-tilt'));
    card.addEventListener('mouseleave', () => {
        card.classList.remove('hovered-tilt');
        card.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) scale(1) translateX(0)';
    });
});

function onPageScroll(scrollVal, velocity = 0) {
    // 1. Scroll Progress Bar
    if (progressBar) {
        const docHeight = document.documentElement.scrollHeight - window.innerHeight;
        const scrollPercent = docHeight > 0 ? (scrollVal / docHeight) * 100 : 0;
        progressBar.style.width = scrollPercent + '%';
    }

    // 2. Parallax elements (floating hero cards scroll at offset rates)
    if (card1 && window.innerWidth > 768) {
        card1.style.transform = `translateY(${scrollVal * 0.12}px) rotate(1deg) translateZ(15px)`;
    }
    if (card2 && window.innerWidth > 768) {
        card2.style.transform = `translateY(${scrollVal * -0.08}px) rotate(-1.5deg) translateZ(-15px)`;
    }

    // 3. Dynamic speed warping & staggered offset of cards on scroll
    scrollCards.forEach((card, idx) => {
        if (card.classList.contains('hovered-tilt')) return;

        const rect = card.getBoundingClientRect();
        const cardCenter = rect.top + rect.height / 2;
        const viewCenter = window.innerHeight / 2;
        const distanceFromCenter = cardCenter - viewCenter;

        const staggerDir = idx % 2 === 0 ? 1 : -1;
        // Even slide right, odd slide left based on position relative to center
        const horizOffset = Math.min(18, Math.max(-18, distanceFromCenter * 0.025)) * staggerDir;

        // Bending scale & tilt relative to scroll velocity
        const tiltVal = Math.min(8, Math.max(-8, velocity * 0.35));
        const scaleVal = Math.min(1.01, Math.max(0.96, 1 - Math.abs(velocity) * 0.0025));

        if (card.classList.contains('active')) {
            card.style.transform = `perspective(1000px) rotateX(${tiltVal}deg) translateX(${horizOffset}px) scale(${scaleVal})`;
        }
    });

    // 4. Trigger standard reveals
    handleScrollReveal();
}

if (lenisInstance) {
    lenisInstance.on('scroll', (e) => {
        onPageScroll(e.scroll, e.velocity);
    });
} else {
    // Fallback to standard native scroll listeners with calculated velocity
    let lastScrollY = window.scrollY;
    let lastScrollTime = Date.now();
    window.addEventListener('scroll', () => {
        const currentScrollY = window.scrollY;
        const currentTime = Date.now();
        const timeDiff = currentTime - lastScrollTime;
        let velocity = 0;
        if (timeDiff > 0) {
            velocity = ((currentScrollY - lastScrollY) / timeDiff) * 15;
        }
        onPageScroll(currentScrollY, velocity);
        lastScrollY = currentScrollY;
        lastScrollTime = currentTime;
    });
}

// Active Nav Links highlighting on scroll
const sections = document.querySelectorAll('section[id]');
function highlightNavMenu() {
    let scrollY = lenisInstance ? lenisInstance.scroll : window.scrollY;
    sections.forEach(current => {
        const sectionHeight = current.offsetHeight;
        const sectionTop = current.offsetTop - 120;
        const sectionId = current.getAttribute('id');
        const navLink = document.querySelector(`.nav-menu a[href*=${sectionId}]`);

        if (navLink) {
            if (scrollY > sectionTop && scrollY <= sectionTop + sectionHeight) {
                document.querySelectorAll('.nav-menu a').forEach(a => a.classList.remove('active'));
                navLink.classList.add('active');
            }
        }
    });
}
if (lenisInstance) {
    lenisInstance.on('scroll', highlightNavMenu);
} else {
    window.addEventListener('scroll', highlightNavMenu);
}

// Initialize components
document.addEventListener('DOMContentLoaded', () => {
    handleScrollReveal();
    highlightNavMenu();
    showSlide(currentSlide);
});
