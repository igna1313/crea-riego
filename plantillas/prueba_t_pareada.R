# Water Budget · Objetivo 4: prueba t de Student pareada del déficit hídrico semanal (histórico vs propuesto por la plataforma)
#
# Uso:
#   1) En la plataforma: «Comparar con histórico» → «Exportar pares para R» (descarga pares_prueba_t_<finca>.csv).
#   2) Ajusta la ruta de «archivo» (abajo) y ejecuta:  Rscript prueba_t_pareada.R   (o ábrelo en RStudio).
#
# El CSV trae una fila por temporada, sector y semana, con el déficit semanal en mm:
#   temporada, sector, semana, inicio, deficit_historico_mm, deficit_propuesto_mm
# La fila «Finca» es el déficit de toda la finca. Es el mismo par (histórico, propuesto) que usa la plataforma:
# t = media(dif) / (DE(dif) / sqrt(n)), gl = n - 1, con dif = histórico - propuesto, y d de Cohen (dz) = media(dif) / DE(dif).

archivo <- "pares_prueba_t_finca.csv"   # <- cambia por el nombre del archivo descargado

d <- read.csv(archivo, stringsAsFactors = FALSE, fileEncoding = "UTF-8")
stopifnot(all(c("sector", "deficit_historico_mm", "deficit_propuesto_mm") %in% names(d)))

prueba <- function(x) {
  x <- x[is.finite(x$deficit_historico_mm) & is.finite(x$deficit_propuesto_mm), ]
  dif <- x$deficit_historico_mm - x$deficit_propuesto_mm
  n <- length(dif)
  if (n < 3) return(data.frame(n = n, media_hist = NA, media_prop = NA, media_dif = NA, t = NA, gl = NA, p = NA, d_cohen = NA))
  if (sd(dif) == 0) return(data.frame(n = n, media_hist = mean(x$deficit_historico_mm), media_prop = mean(x$deficit_propuesto_mm),
                                      media_dif = mean(dif), t = ifelse(mean(dif) == 0, 0, Inf), gl = n - 1, p = ifelse(mean(dif) == 0, 1, 0), d_cohen = NA))
  tt <- t.test(x$deficit_historico_mm, x$deficit_propuesto_mm, paired = TRUE)
  data.frame(n = n, media_hist = mean(x$deficit_historico_mm), media_prop = mean(x$deficit_propuesto_mm),
             media_dif = unname(tt$estimate), t = unname(tt$statistic), gl = unname(tt$parameter), p = tt$p.value,
             d_cohen = mean(dif) / sd(dif))
}

# 1) por sector (todas las temporadas juntas, semana a semana) y para la finca
por_sector <- do.call(rbind, lapply(split(d, d$sector), prueba))
por_sector$sector <- rownames(por_sector)
rownames(por_sector) <- NULL
print(por_sector[, c("sector", "n", "media_hist", "media_prop", "media_dif", "t", "gl", "p", "d_cohen")], digits = 4)

# 2) por sector y temporada
if ("temporada" %in% names(d)) {
  d$grupo <- paste(d$sector, d$temporada, sep = " | ")
  por_temp <- do.call(rbind, lapply(split(d, d$grupo), prueba))
  por_temp$grupo <- rownames(por_temp)
  rownames(por_temp) <- NULL
  print(por_temp[, c("grupo", "n", "media_dif", "t", "gl", "p", "d_cohen")], digits = 4)
}

# 3) todas las semanas de todos los sectores (sin la fila «Finca»)
cat("\nTodos los sectores juntos (sin 'Finca'):\n")
print(prueba(d[d$sector != "Finca", ]), digits = 4)

# Nota: las semanas consecutivas de un sector no son independientes (el déficit se arrastra); un p muy pequeño es optimista.
# Interpretación de d de Cohen: < 0,2 trivial; 0,2–0,5 pequeño; 0,5–0,8 mediano; > 0,8 grande.
