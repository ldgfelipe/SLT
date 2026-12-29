/**
 * Prospección local Fase 1: búsqueda de negocios por localidad + giro
 * con OpenStreetMap (Nominatim + Overpass), gratis y sin clave.
 *
 * Reimplementación clean-room con APIs públicas; no usa código de terceros.
 * Uso justo OSM: User-Agent identificado, geocodificación con caché en
 * memoria y atribución visible en la UI (ODbL).
 */

export interface ProspectCategory {
  key: string;
  label: string;
  group: string;
  /** Filtros Overpass, ej. '["amenity"="dentist"]' */
  osmFilters: string[];
  /** Término para el fallback de búsqueda por categoría en Nominatim */
  nominatimTerm: string;
}

export const PROSPECT_CATEGORIES: ProspectCategory[] = [
  { key: 'dentista', group: 'Salud', label: 'Clínicas dentales', osmFilters: ['["amenity"="dentist"]', '["healthcare"="dentist"]'], nominatimTerm: 'dentist' },
  { key: 'clinica', group: 'Salud', label: 'Clínicas', osmFilters: ['["amenity"="clinic"]', '["healthcare"="clinic"]'], nominatimTerm: 'clinic' },
  { key: 'hospital', group: 'Salud', label: 'Hospitales', osmFilters: ['["amenity"="hospital"]', '["healthcare"="hospital"]'], nominatimTerm: 'hospital' },
  { key: 'medico', group: 'Salud', label: 'Médicos y consultorios', osmFilters: ['["amenity"="doctors"]', '["healthcare"="doctor"]'], nominatimTerm: 'doctor' },
  { key: 'farmacia', group: 'Salud', label: 'Farmacias', osmFilters: ['["amenity"="pharmacy"]', '["healthcare"="pharmacy"]'], nominatimTerm: 'pharmacy' },
  { key: 'veterinaria', group: 'Salud', label: 'Veterinarias', osmFilters: ['["amenity"="veterinary"]'], nominatimTerm: 'veterinary' },
  { key: 'optica', group: 'Salud', label: 'Ópticas', osmFilters: ['["shop"="optician"]'], nominatimTerm: 'optician' },
  { key: 'fisioterapia', group: 'Salud', label: 'Fisioterapia y rehabilitación', osmFilters: ['["healthcare"="physiotherapist"]'], nominatimTerm: 'physiotherapist' },
  { key: 'psicologia', group: 'Salud', label: 'Psicología y terapia', osmFilters: ['["healthcare"="psychotherapist"]'], nominatimTerm: 'psychotherapist' },
  { key: 'laboratorio', group: 'Salud', label: 'Laboratorios clínicos', osmFilters: ['["healthcare"="laboratory"]'], nominatimTerm: 'laboratory' },
  { key: 'medicina-alternativa', group: 'Salud', label: 'Medicina alternativa', osmFilters: ['["healthcare"="alternative"]'], nominatimTerm: 'alternative medicine' },
  { key: 'insumos-medicos', group: 'Salud', label: 'Insumos y equipo médico', osmFilters: ['["shop"="medical_supply"]'], nominatimTerm: 'medical supply' },
  { key: 'herbolaria', group: 'Salud', label: 'Herbolarias y productos naturales', osmFilters: ['["shop"="herbalist"]'], nominatimTerm: 'herbalist' },
  { key: 'audifonos', group: 'Salud', label: 'Aparatos auditivos', osmFilters: ['["shop"="hearing_aids"]'], nominatimTerm: 'hearing aids' },
  { key: 'restaurante', group: 'Comida y bebida', label: 'Restaurantes', osmFilters: ['["amenity"="restaurant"]'], nominatimTerm: 'restaurant' },
  { key: 'cafeteria', group: 'Comida y bebida', label: 'Cafeterías', osmFilters: ['["amenity"="cafe"]'], nominatimTerm: 'cafe' },
  { key: 'bar', group: 'Comida y bebida', label: 'Bares y cantinas', osmFilters: ['["amenity"="bar"]', '["amenity"="pub"]'], nominatimTerm: 'bar' },
  { key: 'comida-rapida', group: 'Comida y bebida', label: 'Comida rápida', osmFilters: ['["amenity"="fast_food"]'], nominatimTerm: 'fast food' },
  { key: 'panaderia', group: 'Comida y bebida', label: 'Panaderías', osmFilters: ['["shop"="bakery"]'], nominatimTerm: 'bakery' },
  { key: 'pasteleria', group: 'Comida y bebida', label: 'Pastelerías y reposterías', osmFilters: ['["shop"="pastry"]'], nominatimTerm: 'pastry' },
  { key: 'carniceria', group: 'Comida y bebida', label: 'Carnicerías', osmFilters: ['["shop"="butcher"]'], nominatimTerm: 'butcher' },
  { key: 'mariscos', group: 'Comida y bebida', label: 'Pescaderías y mariscos', osmFilters: ['["shop"="seafood"]'], nominatimTerm: 'seafood' },
  { key: 'abarrotes', group: 'Comida y bebida', label: 'Abarrotes y tiendas de conveniencia', osmFilters: ['["shop"="convenience"]'], nominatimTerm: 'convenience store' },
  { key: 'supermercado', group: 'Comida y bebida', label: 'Supermercados', osmFilters: ['["shop"="supermarket"]'], nominatimTerm: 'supermarket' },
  { key: 'mercado', group: 'Comida y bebida', label: 'Mercados', osmFilters: ['["amenity"="marketplace"]'], nominatimTerm: 'marketplace' },
  { key: 'heladeria', group: 'Comida y bebida', label: 'Heladerías y paleterías', osmFilters: ['["amenity"="ice_cream"]', '["shop"="ice_cream"]'], nominatimTerm: 'ice cream' },
  { key: 'licoreria', group: 'Comida y bebida', label: 'Licorerías y vinaterías', osmFilters: ['["shop"="alcohol"]', '["shop"="wine"]'], nominatimTerm: 'liquor store' },
  { key: 'cerveceria', group: 'Comida y bebida', label: 'Cervecerías artesanales', osmFilters: ['["craft"="brewery"]'], nominatimTerm: 'brewery' },
  { key: 'alimentos', group: 'Comida y bebida', label: 'Tiendas de alimentos', osmFilters: ['["shop"="food"]', '["shop"="deli"]'], nominatimTerm: 'food store' },
  { key: 'frutas-verduras', group: 'Comida y bebida', label: 'Frutas y verduras', osmFilters: ['["shop"="greengrocer"]'], nominatimTerm: 'greengrocer' },
  { key: 'dulceria', group: 'Comida y bebida', label: 'Dulcerías y confiterías', osmFilters: ['["shop"="confectionery"]'], nominatimTerm: 'confectionery' },
  { key: 'te-cafe', group: 'Comida y bebida', label: 'Té y café para llevar a casa', osmFilters: ['["shop"="tea"]', '["shop"="coffee"]'], nominatimTerm: 'coffee shop' },
  { key: 'ropa', group: 'Comercio', label: 'Tiendas de ropa', osmFilters: ['["shop"="clothes"]'], nominatimTerm: 'clothes shop' },
  { key: 'calzado', group: 'Comercio', label: 'Zapaterías', osmFilters: ['["shop"="shoes"]'], nominatimTerm: 'shoe shop' },
  { key: 'joyeria', group: 'Comercio', label: 'Joyerías', osmFilters: ['["shop"="jewelry"]'], nominatimTerm: 'jewelry' },
  { key: 'electronica', group: 'Comercio', label: 'Electrónica', osmFilters: ['["shop"="electronics"]'], nominatimTerm: 'electronics' },
  { key: 'celulares', group: 'Comercio', label: 'Celulares y accesorios', osmFilters: ['["shop"="mobile_phone"]'], nominatimTerm: 'mobile phone' },
  { key: 'computadoras', group: 'Comercio', label: 'Computadoras y tecnología', osmFilters: ['["shop"="computer"]'], nominatimTerm: 'computer shop' },
  { key: 'muebles', group: 'Comercio', label: 'Mueblerías', osmFilters: ['["shop"="furniture"]'], nominatimTerm: 'furniture' },
  { key: 'ferreteria', group: 'Comercio', label: 'Ferreterías', osmFilters: ['["shop"="hardware"]', '["shop"="doityourself"]'], nominatimTerm: 'hardware store' },
  { key: 'papeleria', group: 'Comercio', label: 'Papelerías', osmFilters: ['["shop"="stationery"]'], nominatimTerm: 'stationery' },
  { key: 'libreria', group: 'Comercio', label: 'Librerías', osmFilters: ['["shop"="books"]'], nominatimTerm: 'bookshop' },
  { key: 'jugueteria', group: 'Comercio', label: 'Jugueterías', osmFilters: ['["shop"="toys"]'], nominatimTerm: 'toy shop' },
  { key: 'deportes-tienda', group: 'Comercio', label: 'Tiendas de deportes', osmFilters: ['["shop"="sports"]'], nominatimTerm: 'sports shop' },
  { key: 'bicicletas', group: 'Comercio', label: 'Tiendas de bicicletas', osmFilters: ['["shop"="bicycle"]'], nominatimTerm: 'bicycle shop' },
  { key: 'floristeria', group: 'Comercio', label: 'Floristerías', osmFilters: ['["shop"="florist"]'], nominatimTerm: 'florist' },
  { key: 'regalos', group: 'Comercio', label: 'Tiendas de regalos', osmFilters: ['["shop"="gift"]'], nominatimTerm: 'gift shop' },
  { key: 'cosmeticos', group: 'Comercio', label: 'Cosméticos y perfumería', osmFilters: ['["shop"="cosmetics"]', '["shop"="perfumery"]'], nominatimTerm: 'cosmetics' },
  { key: 'mascotas-tienda', group: 'Comercio', label: 'Tiendas de mascotas', osmFilters: ['["shop"="pet"]'], nominatimTerm: 'pet shop' },
  { key: 'jardineria-tienda', group: 'Comercio', label: 'Viveros y jardinería', osmFilters: ['["shop"="garden_centre"]'], nominatimTerm: 'garden centre' },
  { key: 'materiales', group: 'Comercio', label: 'Materiales de construcción', osmFilters: ['["shop"="trade"]'], nominatimTerm: 'building materials' },
  { key: 'pintura-tienda', group: 'Comercio', label: 'Tiendas de pintura', osmFilters: ['["shop"="paint"]'], nominatimTerm: 'paint shop' },
  { key: 'electrodomesticos', group: 'Comercio', label: 'Electrodomésticos', osmFilters: ['["shop"="appliance"]'], nominatimTerm: 'appliance store' },
  { key: 'antiguedades', group: 'Comercio', label: 'Antigüedades', osmFilters: ['["shop"="antiques"]'], nominatimTerm: 'antiques' },
  { key: 'segunda-mano', group: 'Comercio', label: 'Segunda mano y bazares', osmFilters: ['["shop"="second_hand"]', '["shop"="charity"]'], nominatimTerm: 'second hand shop' },
  { key: 'departamental', group: 'Comercio', label: 'Tiendas departamentales', osmFilters: ['["shop"="department_store"]'], nominatimTerm: 'department store' },
  { key: 'centro-comercial', group: 'Comercio', label: 'Centros comerciales', osmFilters: ['["shop"="mall"]'], nominatimTerm: 'shopping mall' },
  { key: 'kiosco', group: 'Comercio', label: 'Kioscos', osmFilters: ['["shop"="kiosk"]'], nominatimTerm: 'kiosk' },
  { key: 'bebes', group: 'Comercio', label: 'Bebés y maternidad', osmFilters: ['["shop"="baby_goods"]'], nominatimTerm: 'baby goods' },
  { key: 'musica-tienda', group: 'Comercio', label: 'Instrumentos musicales', osmFilters: ['["shop"="musical_instrument"]'], nominatimTerm: 'musical instruments' },
  { key: 'arte', group: 'Comercio', label: 'Galerías y artículos de arte', osmFilters: ['["shop"="art"]', '["tourism"="gallery"]'], nominatimTerm: 'art gallery' },
  { key: 'videojuegos', group: 'Comercio', label: 'Videojuegos', osmFilters: ['["shop"="video_games"]'], nominatimTerm: 'video games' },
  { key: 'camping', group: 'Comercio', label: 'Camping y aire libre', osmFilters: ['["shop"="outdoor"]'], nominatimTerm: 'outdoor shop' },
  { key: 'belleza', group: 'Belleza y cuidado personal', label: 'Salones de belleza y peluquerías', osmFilters: ['["shop"="hairdresser"]', '["shop"="beauty"]'], nominatimTerm: 'hairdresser' },
  { key: 'spa', group: 'Belleza y cuidado personal', label: 'Spa y masajes', osmFilters: ['["leisure"="spa"]', '["shop"="massage"]'], nominatimTerm: 'spa' },
  { key: 'tatuajes', group: 'Belleza y cuidado personal', label: 'Tatuajes y perforaciones', osmFilters: ['["shop"="tattoo"]'], nominatimTerm: 'tattoo' },
  { key: 'lavanderia', group: 'Belleza y cuidado personal', label: 'Lavanderías', osmFilters: ['["shop"="laundry"]'], nominatimTerm: 'laundry' },
  { key: 'tintoreria', group: 'Belleza y cuidado personal', label: 'Tintorerías', osmFilters: ['["shop"="dry_cleaning"]'], nominatimTerm: 'dry cleaning' },
  { key: 'taller', group: 'Automotriz', label: 'Talleres mecánicos', osmFilters: ['["shop"="car_repair"]'], nominatimTerm: 'car repair' },
  { key: 'agencia-autos', group: 'Automotriz', label: 'Agencias y venta de autos', osmFilters: ['["shop"="car"]'], nominatimTerm: 'car dealer' },
  { key: 'autolavado', group: 'Automotriz', label: 'Autolavados', osmFilters: ['["amenity"="car_wash"]'], nominatimTerm: 'car wash' },
  { key: 'gasolinera', group: 'Automotriz', label: 'Gasolineras', osmFilters: ['["amenity"="fuel"]'], nominatimTerm: 'gas station' },
  { key: 'autopartes', group: 'Automotriz', label: 'Refaccionarias y autopartes', osmFilters: ['["shop"="car_parts"]'], nominatimTerm: 'car parts' },
  { key: 'llantas', group: 'Automotriz', label: 'Llanteras', osmFilters: ['["shop"="tyres"]'], nominatimTerm: 'tyre shop' },
  { key: 'motos', group: 'Automotriz', label: 'Motocicletas', osmFilters: ['["shop"="motorcycle"]'], nominatimTerm: 'motorcycle shop' },
  { key: 'renta-autos', group: 'Automotriz', label: 'Renta de autos', osmFilters: ['["amenity"="car_rental"]'], nominatimTerm: 'car rental' },
  { key: 'estacionamiento', group: 'Automotriz', label: 'Estacionamientos', osmFilters: ['["amenity"="parking"]'], nominatimTerm: 'parking' },
  { key: 'plomeria', group: 'Oficios y servicios', label: 'Plomería', osmFilters: ['["craft"="plumber"]'], nominatimTerm: 'plumber' },
  { key: 'electricista', group: 'Oficios y servicios', label: 'Electricistas', osmFilters: ['["craft"="electrician"]'], nominatimTerm: 'electrician' },
  { key: 'carpinteria', group: 'Oficios y servicios', label: 'Carpinterías', osmFilters: ['["craft"="carpenter"]'], nominatimTerm: 'carpenter' },
  { key: 'herreria', group: 'Oficios y servicios', label: 'Herrerías y metalurgia', osmFilters: ['["craft"="metal_construction"]', '["craft"="blacksmith"]'], nominatimTerm: 'blacksmith' },
  { key: 'pintores', group: 'Oficios y servicios', label: 'Pintores', osmFilters: ['["craft"="painter"]'], nominatimTerm: 'painter' },
  { key: 'cerrajeria', group: 'Oficios y servicios', label: 'Cerrajerías', osmFilters: ['["craft"="key_cutter"]', '["shop"="locksmith"]'], nominatimTerm: 'locksmith' },
  { key: 'zapatero', group: 'Oficios y servicios', label: 'Reparación de calzado', osmFilters: ['["craft"="shoemaker"]'], nominatimTerm: 'shoemaker' },
  { key: 'sastreria', group: 'Oficios y servicios', label: 'Sastrerías y costura', osmFilters: ['["craft"="tailor"]'], nominatimTerm: 'tailor' },
  { key: 'imprenta', group: 'Oficios y servicios', label: 'Imprentas y copiado', osmFilters: ['["craft"="printshop"]', '["shop"="copyshop"]'], nominatimTerm: 'print shop' },
  { key: 'fotografia', group: 'Oficios y servicios', label: 'Estudios de fotografía', osmFilters: ['["shop"="photo"]', '["craft"="photographer"]'], nominatimTerm: 'photographer' },
  { key: 'jardineria', group: 'Oficios y servicios', label: 'Jardinería y paisajismo', osmFilters: ['["craft"="gardener"]'], nominatimTerm: 'gardener' },
  { key: 'clima', group: 'Oficios y servicios', label: 'Aire acondicionado y calefacción', osmFilters: ['["craft"="hvac"]'], nominatimTerm: 'hvac' },
  { key: 'vidrieria', group: 'Oficios y servicios', label: 'Vidrierías', osmFilters: ['["craft"="glazier"]'], nominatimTerm: 'glazier' },
  { key: 'tapiceria', group: 'Oficios y servicios', label: 'Tapicerías', osmFilters: ['["craft"="upholsterer"]'], nominatimTerm: 'upholsterer' },
  { key: 'mudanzas', group: 'Oficios y servicios', label: 'Mudanzas', osmFilters: ['["office"="moving_company"]'], nominatimTerm: 'moving company' },
  { key: 'funeraria', group: 'Oficios y servicios', label: 'Funerarias', osmFilters: ['["shop"="funeral_directors"]'], nominatimTerm: 'funeral directors' },
  { key: 'mascotas-estetica', group: 'Oficios y servicios', label: 'Estética y guardería de mascotas', osmFilters: ['["shop"="pet_grooming"]'], nominatimTerm: 'pet grooming' },
  { key: 'reparacion-electronica', group: 'Oficios y servicios', label: 'Reparación de electrónica', osmFilters: ['["shop"="electronics_repair"]'], nominatimTerm: 'electronics repair' },
  { key: 'abogados', group: 'Profesionales y oficinas', label: 'Despachos de abogados', osmFilters: ['["office"="lawyer"]'], nominatimTerm: 'lawyer' },
  { key: 'contadores', group: 'Profesionales y oficinas', label: 'Contadores y fiscalistas', osmFilters: ['["office"="accountant"]', '["office"="tax_advisor"]'], nominatimTerm: 'accountant' },
  { key: 'inmobiliaria', group: 'Profesionales y oficinas', label: 'Inmobiliarias', osmFilters: ['["office"="estate_agent"]'], nominatimTerm: 'estate agent' },
  { key: 'seguros', group: 'Profesionales y oficinas', label: 'Seguros', osmFilters: ['["office"="insurance"]'], nominatimTerm: 'insurance' },
  { key: 'arquitectos', group: 'Profesionales y oficinas', label: 'Arquitectos', osmFilters: ['["office"="architect"]'], nominatimTerm: 'architect' },
  { key: 'ingenieria', group: 'Profesionales y oficinas', label: 'Ingeniería', osmFilters: ['["office"="engineer"]'], nominatimTerm: 'engineer' },
  { key: 'publicidad', group: 'Profesionales y oficinas', label: 'Publicidad y marketing', osmFilters: ['["office"="advertising_agency"]'], nominatimTerm: 'advertising agency' },
  { key: 'consultoria', group: 'Profesionales y oficinas', label: 'Consultorías', osmFilters: ['["office"="consulting"]'], nominatimTerm: 'consulting' },
  { key: 'tecnologia', group: 'Profesionales y oficinas', label: 'Empresas de tecnología', osmFilters: ['["office"="it"]'], nominatimTerm: 'it company' },
  { key: 'coworking', group: 'Profesionales y oficinas', label: 'Coworking y oficinas compartidas', osmFilters: ['["office"="coworking"]'], nominatimTerm: 'coworking' },
  { key: 'notaria', group: 'Profesionales y oficinas', label: 'Notarías', osmFilters: ['["office"="notary"]'], nominatimTerm: 'notary' },
  { key: 'agencia-viajes', group: 'Profesionales y oficinas', label: 'Agencias de viajes', osmFilters: ['["office"="travel_agent"]', '["shop"="travel_agency"]'], nominatimTerm: 'travel agency' },
  { key: 'financiera', group: 'Profesionales y oficinas', label: 'Servicios financieros', osmFilters: ['["office"="financial"]'], nominatimTerm: 'financial services' },
  { key: 'logistica', group: 'Profesionales y oficinas', label: 'Logística y mensajería', osmFilters: ['["office"="logistics"]'], nominatimTerm: 'logistics' },
  { key: 'reclutamiento', group: 'Profesionales y oficinas', label: 'Reclutamiento y empleo', osmFilters: ['["office"="employment_agency"]'], nominatimTerm: 'employment agency' },
  { key: 'investigacion', group: 'Profesionales y oficinas', label: 'Investigación y estudios', osmFilters: ['["office"="research"]'], nominatimTerm: 'research' },
  { key: 'escuela', group: 'Educación', label: 'Escuelas y colegios', osmFilters: ['["amenity"="school"]'], nominatimTerm: 'school' },
  { key: 'universidad', group: 'Educación', label: 'Universidades', osmFilters: ['["amenity"="university"]', '["amenity"="college"]'], nominatimTerm: 'university' },
  { key: 'kinder', group: 'Educación', label: 'Kínder y preescolar', osmFilters: ['["amenity"="kindergarten"]'], nominatimTerm: 'kindergarten' },
  { key: 'idiomas', group: 'Educación', label: 'Escuelas de idiomas', osmFilters: ['["amenity"="language_school"]'], nominatimTerm: 'language school' },
  { key: 'musica-escuela', group: 'Educación', label: 'Escuelas de música', osmFilters: ['["amenity"="music_school"]'], nominatimTerm: 'music school' },
  { key: 'manejo', group: 'Educación', label: 'Escuelas de manejo', osmFilters: ['["amenity"="driving_school"]'], nominatimTerm: 'driving school' },
  { key: 'guarderia', group: 'Educación', label: 'Guarderías', osmFilters: ['["amenity"="childcare"]'], nominatimTerm: 'childcare' },
  { key: 'biblioteca', group: 'Educación', label: 'Bibliotecas', osmFilters: ['["amenity"="library"]'], nominatimTerm: 'library' },
  { key: 'capacitacion', group: 'Educación', label: 'Capacitación y cursos', osmFilters: ['["amenity"="training"]'], nominatimTerm: 'training' },
  { key: 'hotel', group: 'Hospedaje y turismo', label: 'Hoteles', osmFilters: ['["tourism"="hotel"]'], nominatimTerm: 'hotel' },
  { key: 'hostal', group: 'Hospedaje y turismo', label: 'Hostales', osmFilters: ['["tourism"="hostel"]'], nominatimTerm: 'hostel' },
  { key: 'motel', group: 'Hospedaje y turismo', label: 'Moteles', osmFilters: ['["tourism"="motel"]'], nominatimTerm: 'motel' },
  { key: 'hospedaje', group: 'Hospedaje y turismo', label: 'Casas de huéspedes y apartamentos', osmFilters: ['["tourism"="guest_house"]', '["tourism"="apartment"]', '["tourism"="chalet"]'], nominatimTerm: 'guest house' },
  { key: 'museo', group: 'Hospedaje y turismo', label: 'Museos', osmFilters: ['["tourism"="museum"]'], nominatimTerm: 'museum' },
  { key: 'atraccion', group: 'Hospedaje y turismo', label: 'Atracciones turísticas', osmFilters: ['["tourism"="attraction"]'], nominatimTerm: 'attraction' },
  { key: 'parque-acuatico', group: 'Hospedaje y turismo', label: 'Parques acuáticos y temáticos', osmFilters: ['["leisure"="water_park"]', '["tourism"="theme_park"]'], nominatimTerm: 'water park' },
  { key: 'cine', group: 'Hospedaje y turismo', label: 'Cines', osmFilters: ['["amenity"="cinema"]'], nominatimTerm: 'cinema' },
  { key: 'teatro', group: 'Hospedaje y turismo', label: 'Teatros', osmFilters: ['["amenity"="theatre"]'], nominatimTerm: 'theatre' },
  { key: 'boliche', group: 'Hospedaje y turismo', label: 'Boliches', osmFilters: ['["leisure"="bowling_alley"]'], nominatimTerm: 'bowling alley' },
  { key: 'casino', group: 'Hospedaje y turismo', label: 'Casinos', osmFilters: ['["amenity"="casino"]'], nominatimTerm: 'casino' },
  { key: 'club-nocturno', group: 'Hospedaje y turismo', label: 'Clubes nocturnos y antros', osmFilters: ['["amenity"="nightclub"]'], nominatimTerm: 'nightclub' },
  { key: 'eventos', group: 'Hospedaje y turismo', label: 'Salones y recintos de eventos', osmFilters: ['["amenity"="events_venue"]'], nominatimTerm: 'events venue' },
  { key: 'zoologico', group: 'Hospedaje y turismo', label: 'Zoológicos y acuarios', osmFilters: ['["tourism"="zoo"]', '["tourism"="aquarium"]'], nominatimTerm: 'zoo' },
  { key: 'gimnasio', group: 'Deporte y ocio', label: 'Gimnasios', osmFilters: ['["leisure"="fitness_centre"]'], nominatimTerm: 'gym' },
  { key: 'yoga', group: 'Deporte y ocio', label: 'Yoga y pilates', osmFilters: ['["sport"="yoga"]', '["sport"="pilates"]'], nominatimTerm: 'yoga' },
  { key: 'club-deportivo', group: 'Deporte y ocio', label: 'Clubes y centros deportivos', osmFilters: ['["leisure"="sports_centre"]'], nominatimTerm: 'sports centre' },
  { key: 'alberca', group: 'Deporte y ocio', label: 'Albercas y natación', osmFilters: ['["leisure"="swimming_pool"]'], nominatimTerm: 'swimming pool' },
  { key: 'golf', group: 'Deporte y ocio', label: 'Campos de golf', osmFilters: ['["leisure"="golf_course"]'], nominatimTerm: 'golf course' },
  { key: 'artes-marciales', group: 'Deporte y ocio', label: 'Artes marciales', osmFilters: ['["sport"="martial_arts"]'], nominatimTerm: 'martial arts' },
  { key: 'baile', group: 'Deporte y ocio', label: 'Escuelas y estudios de baile', osmFilters: ['["leisure"="dance"]'], nominatimTerm: 'dance studio' },
  { key: 'estadio', group: 'Deporte y ocio', label: 'Estadios y arenas', osmFilters: ['["leisure"="stadium"]'], nominatimTerm: 'stadium' },
  { key: 'banco', group: 'Finanzas y otros servicios', label: 'Bancos', osmFilters: ['["amenity"="bank"]'], nominatimTerm: 'bank' },
  { key: 'casa-cambio', group: 'Finanzas y otros servicios', label: 'Casas de cambio', osmFilters: ['["amenity"="bureau_de_change"]'], nominatimTerm: 'bureau de change' },
  { key: 'correo', group: 'Finanzas y otros servicios', label: 'Oficinas de correo y paquetería', osmFilters: ['["amenity"="post_office"]'], nominatimTerm: 'post office' },
  { key: 'renta-equipo', group: 'Finanzas y otros servicios', label: 'Renta de equipo y herramientas', osmFilters: ['["shop"="rental"]'], nominatimTerm: 'rental' },
  { key: 'almacenamiento', group: 'Finanzas y otros servicios', label: 'Bodegas y almacenamiento', osmFilters: ['["amenity"="storage_rental"]'], nominatimTerm: 'storage rental' },
];

export interface Prospect {
  osmId: string;
  name: string;
  address: string | null;
  phone: string | null;
  website: string | null;
  email: string | null;
  openingHours: string | null;
  lat: number | null;
  lon: number | null;
}

export interface ProspectSearchResult {
  prospects: Prospect[];
  source: 'overpass' | 'nominatim-fallback';
  centerLabel: string;
}

const USER_AGENT = 'SLT-Prospecting/1.0 (plataforma de agencia; contacto via dashboard)';
const NOMINATIM = 'https://nominatim.openstreetmap.org';
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const geocodeCache = new Map<string, { lat: number; lon: number; label: string }>();

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function geocodeCity(locality: string): Promise<{ lat: number; lon: number; label: string }> {
  const key = locality.trim().toLowerCase();
  const cached = geocodeCache.get(key);
  if (cached) return cached;

  const url = `${NOMINATIM}/search?format=jsonv2&limit=1&q=${encodeURIComponent(locality)}`;
  const res = await fetchWithTimeout(
    url,
    { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } },
    15000
  );
  if (!res.ok) throw new Error(`Nominatim respondió ${res.status} al buscar la localidad.`);
  const data = (await res.json()) as Array<{ lat: string; lon: string; display_name: string }>;
  if (!data.length) throw new Error(`No se encontró la localidad "${locality}". Revisa el nombre o agrega el estado/país.`);
  const result = {
    lat: Number(data[0].lat),
    lon: Number(data[0].lon),
    label: data[0].display_name,
  };
  geocodeCache.set(key, result);
  return result;
}

function buildAddress(tags: Record<string, string>): string | null {
  const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ');
  const parts = [
    street,
    tags['addr:suburb'] || tags['addr:neighbourhood'],
    tags['addr:city'],
    tags['addr:postcode'],
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

function prospectFromTags(
  osmId: string,
  tags: Record<string, string>,
  lat: number | null,
  lon: number | null
): Prospect | null {
  const name = (tags.name || '').trim();
  if (!name) return null;
  return {
    osmId,
    name,
    address: buildAddress(tags),
    phone: tags.phone || tags['contact:phone'] || null,
    website: tags.website || tags['contact:website'] || null,
    email: (tags.email || tags['contact:email'] || '').trim().toLowerCase() || null,
    openingHours: tags.opening_hours || null,
    lat,
    lon,
  };
}

function dedupeProspects(prospects: Prospect[]): Prospect[] {
  const seen = new Set<string>();
  const out: Prospect[] = [];
  for (const p of prospects) {
    const phoneKey = p.phone ? p.phone.replace(/\D/g, '') : '';
    const keys = [p.osmId, phoneKey ? `tel:${phoneKey}` : '', p.email ? `mail:${p.email}` : ''].filter(Boolean);
    if (keys.some((k) => seen.has(k))) continue;
    keys.forEach((k) => seen.add(k));
    out.push(p);
  }
  return out;
}

async function searchOverpass(
  category: ProspectCategory,
  center: { lat: number; lon: number },
  radiusKm: number
): Promise<Prospect[]> {
  const radiusM = Math.round(radiusKm * 1000);
  const clauses = category.osmFilters
    .map((f) => `nwr${f}(around:${radiusM},${center.lat},${center.lon});`)
    .join('\n');
  const query = `[out:json][timeout:25];\n(\n${clauses}\n);\nout center tags 100;`;

  let lastError: Error | null = null;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            'User-Agent': USER_AGENT,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: `data=${encodeURIComponent(query)}`,
        },
        30000
      );
      if (!res.ok) throw new Error(`Overpass respondió ${res.status}`);
      const data = (await res.json()) as {
        elements?: Array<{
          type: string;
          id: number;
          lat?: number;
          lon?: number;
          center?: { lat: number; lon: number };
          tags?: Record<string, string>;
        }>;
      };
      const prospects = (data.elements || [])
        .map((el) =>
          prospectFromTags(
            `${el.type}/${el.id}`,
            el.tags || {},
            el.lat ?? el.center?.lat ?? null,
            el.lon ?? el.center?.lon ?? null
          )
        )
        .filter((p): p is Prospect => p !== null);
      return dedupeProspects(prospects);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastError || new Error('Overpass no respondió.');
}

async function searchNominatimFallback(
  category: ProspectCategory,
  center: { lat: number; lon: number },
  radiusKm: number
): Promise<Prospect[]> {
  // Caja aproximada del radio (1 grado lat ≈ 111 km)
  const dLat = radiusKm / 111;
  const dLon = radiusKm / (111 * Math.max(0.2, Math.cos((center.lat * Math.PI) / 180)));
  const viewbox = [
    center.lon - dLon,
    center.lat + dLat,
    center.lon + dLon,
    center.lat - dLat,
  ].join(',');
  const url =
    `${NOMINATIM}/search?format=jsonv2&limit=50&extratags=1&addressdetails=1` +
    `&viewbox=${viewbox}&bounded=1&q=${encodeURIComponent(category.nominatimTerm)}`;
  const res = await fetchWithTimeout(
    url,
    { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } },
    20000
  );
  if (!res.ok) throw new Error(`Nominatim respondió ${res.status} en la búsqueda de respaldo.`);
  const data = (await res.json()) as Array<{
    osm_type: string;
    osm_id: number;
    lat: string;
    lon: string;
    name?: string;
    display_name: string;
    extratags?: Record<string, string>;
    address?: Record<string, string>;
  }>;
  const prospects = data
    .map((item) => {
      const tags: Record<string, string> = { ...(item.extratags || {}) };
      if (!tags.name) tags.name = item.name || item.display_name.split(',')[0];
      if (item.address) {
        tags['addr:street'] = tags['addr:street'] || item.address.road || '';
        tags['addr:housenumber'] = tags['addr:housenumber'] || item.address.house_number || '';
        tags['addr:suburb'] = tags['addr:suburb'] || item.address.suburb || item.address.neighbourhood || '';
        tags['addr:city'] = tags['addr:city'] || item.address.city || item.address.town || '';
        tags['addr:postcode'] = tags['addr:postcode'] || item.address.postcode || '';
      }
      return prospectFromTags(
        `${item.osm_type}/${item.osm_id}`,
        tags,
        Number(item.lat),
        Number(item.lon)
      );
    })
    .filter((p): p is Prospect => p !== null);
  return dedupeProspects(prospects);
}

export async function searchProspectsOSM(input: {
  categoryKey: string;
  locality: string;
  radiusKm: number;
}): Promise<ProspectSearchResult> {
  const category = PROSPECT_CATEGORIES.find((c) => c.key === input.categoryKey);
  if (!category) throw new Error('Giro no válido.');
  const locality = input.locality.trim();
  if (!locality) throw new Error('Indica la localidad o ciudad.');
  const radiusKm = Math.min(50, Math.max(1, Number(input.radiusKm) || 10));

  const center = await geocodeCity(locality);
  try {
    const prospects = await searchOverpass(category, center, radiusKm);
    return { prospects, source: 'overpass', centerLabel: center.label };
  } catch {
    // Overpass a veces no responde (timeout en instancias públicas):
    // respaldo con búsqueda por categoría de Nominatim acotada a la zona.
    const prospects = await searchNominatimFallback(category, center, radiusKm);
    return { prospects, source: 'nominatim-fallback', centerLabel: center.label };
  }
}
