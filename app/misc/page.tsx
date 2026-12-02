import Link from "@/components/shared/AppLink";
import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import CardContent from "@mui/material/CardContent";
import { MISC } from "@/lib/misc";

export const metadata = { title: "Misc" };

export default function MiscPage() {
  return (
    <Container maxWidth="md" sx={{ py: { xs: 2, md: 6 } }}>
      <Stack spacing={1} sx={{ mb: 4 }}>
        <Typography variant="h3" component="h1">
          Misc
        </Typography>
        <Typography variant="h6" component="p" sx={{ color: "text.secondary", fontWeight: 400 }}>
          Odds and ends
        </Typography>
      </Stack>

      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}>
        {MISC.map((m) => (
          <Card key={m.slug} variant="outlined">
            <CardActionArea component={Link} href={m.href} sx={{ height: "100%" }}>
              <Box
                component="pre"
                aria-hidden
                sx={{
                  m: 0,
                  py: 3,
                  bgcolor: "#05070c",
                  color: "#cfd8ea",
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
                  fontSize: 16,
                  lineHeight: 1.15,
                  textAlign: "center",
                }}
              >
                {m.preview}
              </Box>
              <CardContent>
                <Stack spacing={1}>
                  <Typography variant="h5" component="h2">
                    {m.name}
                  </Typography>
                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                    {m.tagline}
                  </Typography>
                </Stack>
              </CardContent>
            </CardActionArea>
          </Card>
        ))}
      </Box>
    </Container>
  );
}
