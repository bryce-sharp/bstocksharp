import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/components/shared/AppLink";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import CardContent from "@mui/material/CardContent";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { DEV_GROUPS, isDevSite } from "@/lib/dev";

export const metadata: Metadata = { title: "Dev pages", robots: { index: false } };

// A dev page itself: only on your own machine.
export default function DevPagesPage() {
  if (!isDevSite) notFound();
  return (
    <Container maxWidth="md" sx={{ py: { xs: 2, md: 6 } }}>
      <Stack spacing={1} sx={{ mb: 4 }}>
        <Typography variant="h3" component="h1">
          Dev pages
        </Typography>
        <Typography variant="h6" component="p" sx={{ color: "text.secondary", fontWeight: 400 }}>
          Labs, art sheets and mockups. They exist only on your own machine.
        </Typography>
      </Stack>
      <Stack spacing={4}>
        {DEV_GROUPS.map((group) => (
          <Box key={group.app} component="section" aria-labelledby={`dev-${group.app}`}>
            <Typography id={`dev-${group.app}`} variant="h5" component="h2" sx={{ mb: 1.5 }}>
              {group.app}
            </Typography>
            <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}>
              {group.pages.map((page) => (
                <Card key={page.href} variant="outlined">
                  <CardActionArea component={Link} href={page.href} sx={{ height: "100%" }}>
                    <CardContent>
                      <Stack spacing={0.5}>
                        <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>
                          {page.name}
                        </Typography>
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          {page.about}
                        </Typography>
                        <Typography variant="caption" sx={{ color: "text.secondary", fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" }}>
                          {page.href}
                        </Typography>
                      </Stack>
                    </CardContent>
                  </CardActionArea>
                </Card>
              ))}
            </Box>
          </Box>
        ))}
      </Stack>
    </Container>
  );
}
